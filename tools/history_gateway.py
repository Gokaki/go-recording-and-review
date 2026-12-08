"""Validate saved games and provide a cancellable mobile KataGo session."""

import hashlib
import math
import queue
import re
import sys
import threading
import time
import uuid
from pathlib import Path

ACQUISITION = Path(__file__).resolve().parents[1] / 'backend' / 'acquisition'
sys.path[:0] = [str(ACQUISITION / 'interface'), str(ACQUISITION / 'integration_round')]
from katago_input import history_request  # noqa: E402
import katago_input as game_rules  # noqa: E402
from katago_session import KataGoSession, ProtocolError  # noqa: E402

MODEL = 'kata1-b18c384nbt-s9996604416-d4316597426.bin.gz'
MODEL_SHA256 = '9d7a6afed8ff5b74894727e156f04f0cd36060a24824892008fbb6e0cba51f1d'
DEFAULT_MODEL = Path.home() / '.cache/go-acquisition/katago13-official-model' / MODEL
DEFAULT_BINARY = Path.home() / '.cache/go-acquisition/katago-v1.18.2/katago'
CONFIG = ACQUISITION / 'integration_round/trained_engine.cfg'
HISTORY_BODY_LIMIT = 4 * 1024 * 1024
MAX_MOVES = 4096
MAX_REVISION = 2**53 - 1
# Covers the current 120 s mobile bridge wait and bounded 8 s HTTP body read.
QUERY_RETENTION_SECONDS = 180
MAX_TRACKED_QUERIES = 1024
DEFAULT_SEARCH_THREADS = 1
MAX_SEARCH_THREADS = 4


class AnalysisCancelled(Exception):
    pass


class RequestConflict(Exception):
    pass


class AnalysisBusy(Exception):
    pass


class EngineRejected(Exception):
    pass


def validate_search_threads(value):
    if type(value) is not int or not 1 <= value <= MAX_SEARCH_THREADS:
        raise ValueError(f'search_threads must be an integer from 1 through {MAX_SEARCH_THREADS}')
    return value


def query_identifier(value):
    if not isinstance(value, str) or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}', value):
        raise ValueError('Use a 1–128 character ASCII query_id')
    return value


def prepare_history(body):
    if not isinstance(body, dict):
        raise ValueError('Supply a game analysis request')
    logical_id = query_identifier(body.get('query_id'))
    record = body.get('record')
    if (not isinstance(record, dict) or type(record.get('schema_version')) is not int
            or record['schema_version'] != 2 or record.get('kind') != 'go-game'):
        raise ValueError('Supply a saved go-game record (schema_version 2)')
    record_id = record.get('id')
    try:
        canonical_id = str(uuid.UUID(record_id)) if isinstance(record_id, str) else None
    except ValueError:
        canonical_id = None
    if canonical_id is None or canonical_id != record_id.lower():
        raise ValueError('record.id must be a UUID in canonical form')
    revision, saved_revision = body.get('record_revision'), record.get('revision')
    if (type(revision) is not int or type(saved_revision) is not int
            or not 0 <= revision <= MAX_REVISION):
        raise ValueError('Supply a nonnegative integer record revision')
    if saved_revision != revision:
        raise RequestConflict('record_revision does not match record.revision')
    if 'current_states' not in record or 'player_to_move' not in record:
        raise ValueError('Supply the current board and next player for replay verification')
    moves = record.get('moves')
    if not isinstance(moves, list) or len(moves) > MAX_MOVES:
        raise ValueError(f'Supply an ordered move list of at most {MAX_MOVES} entries')
    if any(not isinstance(move, list) or len(move) != 2
           or not isinstance(move[1], str) or len(move[1]) > 4 for move in moves):
        raise ValueError('Each move must contain a player and a GTP coordinate or pass')
    turn = body.get('selected_turn')
    if type(turn) is not int or not 0 <= turn <= len(moves):
        raise ValueError(f'selected_turn must be an integer from 0 through {len(moves)}')
    automatic = body.get('analysis_origin') == 'automatic-recording'
    if automatic:
        if record.get('reviewed') is not False:
            raise ValueError('Automatic recording requires reviewed:false')
        size=game_rules.board_size(record.get('board_size'))
        if record.get('coordinate_system')!='top-left-row-major':
            raise ValueError('Set coordinate_system to top-left-row-major')
        initial=game_rules.flat_board(record.get('initial_states'),size)
        game_rules.check_setup(initial,size)
        rules,komi,player=record.get('rules'),record.get('komi'),record.get('initial_player')
        if not isinstance(rules,str) or rules not in game_rules.KO_RULES:
            raise ValueError('Select a supported rule set')
        if type(komi) not in (int,float) or not math.isfinite(komi) or not -400<=komi<=400 or (2*komi)%1:
            raise ValueError('Komi must be an integer or half-integer in [-400,400]')
        if player not in ('B','W'):raise ValueError('Set initial_player to B or W')
        final,next_player,_=game_rules.replay(initial,moves,size,player,rules)
        if game_rules.flat_board(record['current_states'],size)!=final or record['player_to_move']!=next_player:
            raise ValueError('Move history does not reproduce the recorded final position and player')
        request={'id':logical_id,'boardXSize':size,'boardYSize':size,'rules':rules,'komi':komi,'initialPlayer':player,'initialStones':game_rules.setup_pairs(initial,size),'moves':[list(m) for m in moves],'analyzeTurns':[turn]}
    else:
        request = history_request(record, logical_id, analyze_turns=[turn])
    request['maxVisits'] = 32
    request['overrideSettings'] = {'reportAnalysisWinratesAs': 'BLACK'}
    return request, {'record_id': record_id, 'record_revision': revision, 'selected_turn': turn}


class MobileKataGoSession(KataGoSession):
    """Use the existing JSON-line transport with one cancellable turn at a time."""

    def query_history(self, request, cancelled, deadline, grace, on_stop):
        turn = request['analyzeTurns'][0]
        self._serial += 1
        wire = {**request, 'id': f'{self._prefix}:{self._serial}'}
        if cancelled.is_set():
            raise AnalysisCancelled('History analysis cancelled')
        if self._fatal:
            raise self._fatal
        self._write(wire, deadline)

        warnings = []
        while True:
            if cancelled.is_set() or time.monotonic() >= deadline:
                confirmed = self.stop_query(wire['id'], turn, grace)
                on_stop(confirmed)
                if cancelled.is_set():
                    raise AnalysisCancelled('History analysis cancelled')
                raise TimeoutError('History analysis timed out')
            message = self.next_message(min(0.05, max(0, deadline - time.monotonic())))
            if message is None or message.get('id') != wire['id']:
                continue
            if 'error' in message:
                raise EngineRejected(str(message['error']))
            if 'warning' in message:
                if len(warnings) < 32:
                    warnings.append(message)
                continue
            self.check_final(message, turn)
            if cancelled.is_set():
                on_stop(True)
                raise AnalysisCancelled('History analysis cancelled')
            if time.monotonic() >= deadline:
                on_stop(True)
                raise TimeoutError('History analysis timed out')
            if (message.get('noResults') is True or not isinstance(message.get('rootInfo'), dict)
                    or not isinstance(message.get('moveInfos'), list)):
                raise ProtocolError('No complete KataGo analysis for the requested turn')
            return wire, message, warnings

    def next_message(self, timeout):
        try:
            message = self._messages.get(timeout=timeout)
        except queue.Empty:
            return None
        if isinstance(message, Exception):
            raise message
        return message

    @staticmethod
    def check_final(message, expected_turn):
        if (message.get('isDuringSearch') is not False or type(message.get('turnNumber')) is not int
                or message['turnNumber'] != expected_turn):
            raise ProtocolError('KataGo returned an unexpected final turn')

    def stop_query(self, wire_id, turn, grace):
        deadline = time.monotonic() + grace
        try:
            self._write({'id': f'cancel:{wire_id}', 'action': 'terminate', 'terminateId': wire_id},
                        deadline)
            while time.monotonic() < deadline:
                message = self.next_message(max(0, deadline - time.monotonic()))
                if message is None:
                    break
                if message.get('id') != wire_id or 'warning' in message:
                    continue
                if 'error' not in message:
                    self.check_final(message, turn)
                return True
        except (OSError, ProtocolError, ValueError):
            pass
        # An acknowledgement alone does not establish that the search ended.
        return False


class HistoryAnalysis:
    def __init__(self, binary=DEFAULT_BINARY, model=DEFAULT_MODEL, *, timeout=30, grace=1,
                 session_factory=MobileKataGoSession, retention=QUERY_RETENTION_SECONDS,
                 query_limit=MAX_TRACKED_QUERIES, search_threads=DEFAULT_SEARCH_THREADS):
        self.search_threads = validate_search_threads(search_threads)
        self.binary = Path(binary).expanduser().resolve()
        self.model = Path(model).expanduser().resolve()
        self.timeout = timeout
        self.grace = grace
        if retention <= 0 or type(query_limit) is not int or query_limit < 1:
            raise ValueError('Query tracking needs a positive retention and capacity')
        self._retention = retention
        self._query_limit = query_limit
        self._session_factory = session_factory
        self._session = None
        self._active = None
        self._recent = {}
        self._closing = False
        self._state = threading.Condition()

    def _expire_queries(self):
        now = time.monotonic()
        for query_id, (_, end) in list(self._recent.items()):
            if end <= now:
                del self._recent[query_id]

    def _remember_query(self, query_id, status):
        self._recent[query_id] = (status, time.monotonic() + self._retention)

    def _has_query_capacity(self):
        return len(self._recent) + (self._active is not None) < self._query_limit

    def _finish_active(self, query_id):
        self._remember_query(query_id, 'finished')
        self._active = None
        self._state.notify_all()

    def _get_session(self):
        if self._session is None:
            if not self.binary.is_file() or not self.model.is_file():
                raise ProtocolError('Install the configured KataGo executable and b18 model on the gateway computer')
            with self.model.open('rb') as model_file:
                actual_sha = hashlib.file_digest(model_file, 'sha256').hexdigest()
            if actual_sha != MODEL_SHA256:
                raise ProtocolError('The model SHA-256 differs from the recorded b18 model. Use the model listed in docs/backend-setup.md')
            options = {}
            if self.search_threads != DEFAULT_SEARCH_THREADS:
                options['command'] = [
                    str(self.binary), 'analysis', '-config', str(CONFIG), '-model', str(self.model),
                    '-override-config', f'numSearchThreadsPerAnalysisThread={self.search_threads}',
                ]
            self._session = self._session_factory(self.binary, CONFIG, self.model, **options)
        return self._session

    def _discard_session(self):
        if self._session is None:
            return
        session, self._session = self._session, None
        try:
            session.process.kill()
        except ProcessLookupError:
            pass
        session.close()

    def analyse(self, body):
        if not isinstance(body, dict):
            raise ValueError('Supply a game analysis request')
        logical_id = query_identifier(body.get('query_id'))
        cancelled = threading.Event()
        with self._state:
            self._expire_queries()
            if self._closing:
                raise AnalysisBusy('History analysis service is shutting down')
            stored = self._recent.get(logical_id)
            if stored:
                if stored[0] == 'cancelled-before-start':
                    self._remember_query(logical_id, 'finished')
                    raise AnalysisCancelled('History analysis cancelled')
                raise RequestConflict('This query_id has already finished; use a new query_id')
            if self._active is not None:
                if self._active[0] == logical_id:
                    raise RequestConflict('This query_id is already active')
                raise AnalysisBusy('History analysis is busy')
            if not self._has_query_capacity():
                raise AnalysisBusy('History query tracking is full; try again later')
            self._active = (logical_id, cancelled)
        started = time.monotonic()
        stopped = None

        def on_stop(final_received):
            nonlocal stopped
            stopped = final_received

        try:
            request, binding = prepare_history(body)
            if cancelled.is_set():
                raise AnalysisCancelled('History analysis cancelled')
            try:
                wire, response, warnings = self._get_session().query_history(
                    request, cancelled, started + self.timeout, self.grace, on_stop)
            except (AnalysisCancelled, TimeoutError):
                if stopped is not True:
                    self._discard_session()
                raise
            except (OSError, ProtocolError, ValueError):
                self._discard_session()
                raise
            with self._state:
                if cancelled.is_set():
                    raise AnalysisCancelled('History analysis cancelled')
                self._finish_active(logical_id)
            return {
                **binding,
                'query_id': logical_id, 'input_id': logical_id,
                'request_id': wire['id'], 'input_request': wire, 'analyses': [response],
                'warnings': warnings, 'input_mode': 'automatic-game-history' if body.get('analysis_origin')=='automatic-recording' else 'reviewed-game-history',
                'analysis_origin':body.get('analysis_origin','manual-review'),
                'engine_model': MODEL, 'engine_model_sha256': MODEL_SHA256,
                'value_perspective': 'BLACK',
                'model_purpose': 'KataGo b18 trained network, 32 visits at the selected recorded position.',
                'elapsed_ms': (time.monotonic() - started) * 1000,
            }
        finally:
            with self._state:
                if self._active == (logical_id, cancelled):
                    self._finish_active(logical_id)

    def cancel(self, body):
        if not isinstance(body, dict):
            raise ValueError('Supply the active query_id')
        logical_id = query_identifier(body.get('query_id'))
        with self._state:
            self._expire_queries()
            if self._active is not None and self._active[0] == logical_id:
                self._active[1].set()
                return 202, {'query_id': logical_id, 'status': 'cancellation-requested'}
            stored = self._recent.get(logical_id)
            if stored and stored[0] == 'finished':
                return 200, {'query_id': logical_id, 'status': 'already-finished'}
            if stored is None:
                if not self._has_query_capacity():
                    raise AnalysisBusy('History query tracking is full; cancellation was not recorded')
                self._remember_query(logical_id, 'cancelled-before-start')
            return 202, {'query_id': logical_id, 'status': 'cancellation-recorded'}

    def close(self):
        with self._state:
            self._closing = True
            if self._active:
                self._active[1].set()
            self._state.wait_for(lambda: self._active is None)
        self._discard_session()
