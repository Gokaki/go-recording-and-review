"""HTTP contracts and KataGo JSON-line handling with a controlled engine child."""

import copy
import http.client
import json
import subprocess
import sys
import threading
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
from history_gateway import HistoryAnalysis, MobileKataGoSession  # noqa: E402
from phone_gateway import create_server  # noqa: E402

TOKEN = 'local-gateway-test-token'


def game():
    initial = [0] * 81
    for index in (63, 65, 73):
        initial[index] = 1  # A2, C2, B1
    initial[64] = 2  # B2
    final = initial.copy()
    final[55] = 1  # B3 captures B2
    final[64] = 0
    final[50] = 1  # F4
    return {
        'record': {
            'schema_version': 2, 'kind': 'go-game', 'id': 'd523a5df-02d6-48e6-a460-2299ae8e1345',
            'revision': 7, 'coordinate_system': 'top-left-row-major', 'board_size': 9,
            'rules': 'japanese', 'komi': 6.5, 'initial_player': 'B', 'initial_states': initial,
            'moves': [['B', 'B3'], ['W', 'pass'], ['B', 'F4']], 'reviewed': True,
            'current_states': final, 'player_to_move': 'W', 'status': 'ended',
            'observations': [], 'bookmarks': [], 'corrections': [], 'gaps': [],
            'created_at': '2026-12-01T04:00:00Z', 'updated_at': '2026-12-01T04:01:00Z',
        },
        'selected_turn': 2, 'record_revision': 7, 'query_id': 'request-initial',
    }


def fake_engine(mode):
    pending = None

    def emit(msg):
        print(json.dumps(msg), flush=True)

    for line in sys.stdin:
        msg = json.loads(line)
        if msg.get('action') == 'terminate':
            print(f'terminate {msg["terminateId"]}', file=sys.stderr, flush=True)
            emit(msg)
            if mode != 'ack-only':
                emit({'id': pending['id'], 'turnNumber': pending['analyzeTurns'][0],
                      'isDuringSearch': False, 'noResults': True})
                mode = 'success'
            continue
        pending = msg
        print(f'analysis {msg["id"]}', file=sys.stderr, flush=True)
        turn = msg['analyzeTurns'][0]
        if mode == 'reject':
            emit({'id': msg['id'], 'error': 'Engine denied test request'})
        elif mode == 'success' or mode == 'wrong-turn':
            emit({'id': msg['id'], 'turnNumber': turn, 'isDuringSearch': True,
                  'rootInfo': {'visits': 1}})
            # A stale message from a different query must never become the result.
            emit({'id': 'stale:1', 'turnNumber': turn, 'isDuringSearch': False,
                  'rootInfo': {'visits': 99}, 'moveInfos': []})
            emit({'id': msg['id'], 'turnNumber': turn + (mode == 'wrong-turn'),
                  'isDuringSearch': False, 'rootInfo': {'visits': 32}, 'moveInfos': []})


class ControlledAnalysis(HistoryAnalysis):
    def __init__(self, mode, **kwargs):
        super().__init__(**kwargs)
        self.mode = mode
        self.sessions = []

    def _get_session(self):
        if self._session is None:
            mode = self.mode if not self.sessions else 'success'
            self._session = MobileKataGoSession(None, None, None, command=[
                sys.executable, '-B', __file__, '--fake-engine', mode,
            ])
            self.sessions.append(self._session)
        return self._session


class HistoryHTTPTest(unittest.TestCase):
    def setUp(self):
        self.pool = ThreadPoolExecutor(max_workers=1)
        self.addCleanup(self.pool.shutdown)

    def start(self, mode='success', **kwargs):
        self.history = ControlledAnalysis(mode, **kwargs)
        server = create_server(port=0, token=TOKEN, history=self.history)
        self.addCleanup(server.server_close)
        thread = threading.Thread(target=server.serve_forever, kwargs={'poll_interval': .02}, daemon=True)
        thread.start()
        self.addCleanup(server.shutdown)
        self.base = f'http://127.0.0.1:{server.server_port}'

    def post(self, body, path='/analyse-history', token=TOKEN):
        headers = {'Content-Type': 'application/json', 'Authorization': f'Bearer {token}'}
        try:
            with urlopen(Request(self.base + path, json.dumps(body).encode(), headers), timeout=5) as reply:
                return reply.status, json.load(reply)
        except HTTPError as reply:
            with reply:
                return reply.code, json.load(reply)

    def wait_until_running(self):
        deadline = time.monotonic() + 2
        while time.monotonic() < deadline:
            if self.history.sessions and self.history.sessions[0].stderr_tail:
                return self.history.sessions[0]
            time.sleep(.01)
        self.fail('Controlled child did not receive an analysis request')

    def test_full_game_selects_existing_turn_and_binds_result(self):
        self.start()
        request = game()
        for turn in (2, 0, 3):
            with self.subTest(turn=turn):
                request.update(selected_turn=turn, query_id=f'turn-{turn}')
                status, value = self.post(request)
                self.assertEqual(status, 200, value)
                self.assertEqual(value['input_request']['moves'], request['record']['moves'])
                self.assertEqual(value['input_request']['analyzeTurns'], [turn])
                self.assertIn(['W', 'B2'], value['input_request']['initialStones'])
                self.assertEqual(value['record_id'], request['record']['id'])
                self.assertEqual((value['record_revision'], value['selected_turn'], value['query_id']),
                                 (7, turn, f'turn-{turn}'))
                analysis = value['analyses'][0]
                self.assertEqual((analysis['id'], analysis['rootInfo']['visits'], analysis['turnNumber']),
                                 (value['request_id'], 32, turn))
                self.assertEqual(value['input_request']['id'], value['request_id'])
        self.assertEqual(len(self.history.sessions), 1)

    def test_browser_payload_projection_is_accepted_over_http(self):
        self.start()
        fixture = game()
        fixture['record'].update(observations=[{'local_photo': 'fixture-only'}],
                                 title='Fixture title', note='Fixture note')
        ui = Path(__file__).resolve().parents[1] / 'app/src/main/assets/ui/history-analysis.mjs'
        program = """
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
const {historyAnalysisBody}=await import(pathToFileURL(process.argv[1]));
let ticket=JSON.parse(fs.readFileSync(0,'utf8'));
process.stdout.write(JSON.stringify(historyAnalysisBody(ticket)));
"""
        projected = subprocess.run(['node', '--input-type=module', '-e', program, str(ui)],
                                   input=json.dumps(fixture), text=True, capture_output=True,
                                   check=True, timeout=5)
        outgoing = json.loads(projected.stdout)
        self.assertFalse({'status','observations','bookmarks','corrections','gaps',
                          'title','note','created_at','updated_at'} & outgoing['record'].keys())
        self.assertEqual(outgoing['record']['moves'], fixture['record']['moves'])
        status, result = self.post(outgoing)
        self.assertEqual(status, 200, result)
        self.assertEqual(result['record_id'], fixture['record']['id'])
        self.assertEqual(result['record_revision'], fixture['record_revision'])
        self.assertEqual(result['selected_turn'], fixture['selected_turn'])

    def test_validation_runs_before_engine(self):
        self.start()
        fixture = game()
        tests = [({'selected_turn': 4}, {}, 400), ({'selected_turn': True}, {}, 400),
                 ({'record_revision': 6}, {}, 409), ({'record_revision': True}, {}, 400),
                 ({'query_id': 'bad\n'}, {}, 400), ({}, {'reviewed': False}, 400),
                 ({}, {'kind': 'photo-position'}, 400), ({}, {'id': 'not-a-uuid'}, 400),
                 ({}, {'player_to_move': 'B'}, 400),
                 ({}, {'current_states': fixture['record']['initial_states']}, 400),
                 ({'selected_turn': 0}, {'moves': [['B', 'B3'], ['W', 'pass'], ['B', 'B3']]}, 400),
                 ({}, {'moves': [['W', 'B3'], ['W', 'pass'], ['B', 'F4']]}, 400)]
        for index, (outer, record, expected) in enumerate(tests):
            with self.subTest(outer=outer, record=record):
                candidate = copy.deepcopy(fixture)
                candidate['query_id'] = f'validation-{index}'
                candidate.update(outer)
                candidate['record'].update(record)
                self.assertEqual(self.post(candidate)[0], expected)
        self.assertEqual(self.post(fixture, token='wrong')[0], 401)
        self.assertEqual(self.post({'query_id': fixture['query_id']}, '/analyse-history/cancel', token='wrong')[0], 401)
        self.assertEqual(self.history.sessions, [])

    def test_cancel_reaches_child_and_releases_search(self):
        self.start('pending', timeout=2, grace=.5)
        fixture = game()
        active = self.pool.submit(self.post, fixture)
        child = self.wait_until_running()
        self.assertEqual(self.post(fixture)[0], 409)
        self.assertEqual(self.post({**fixture, 'query_id': 'other-active'})[0], 429)
        early, pending = self.post({'query_id': 'other-active'}, '/analyse-history/cancel')
        self.assertEqual((early, pending['status']), (202, 'cancellation-recorded'))
        self.assertEqual(self.post({'query_id': fixture['query_id']}, '/analyse-history/cancel')[0], 202)
        status, result = active.result(timeout=3)
        self.assertEqual((status, result['code']), (409, 'analysis-cancelled'))
        self.assertTrue(any(line.startswith('terminate ') for line in child.stderr_tail))
        self.assertEqual(self.post({**fixture, 'query_id': 'after-cancel'})[0], 200)
        self.assertEqual(len(self.history.sessions), 1)
        finished, detail = self.post({'query_id': fixture['query_id']}, '/analyse-history/cancel')
        self.assertEqual((finished, detail['status']), (200, 'already-finished'))

    def test_cancel_while_analysis_body_is_arriving_never_starts_engine(self):
        self.start()
        fixture = game()
        data = json.dumps(fixture).encode()
        address = self.base.removeprefix('http://')
        connection = http.client.HTTPConnection(address, timeout=3)
        self.addCleanup(connection.close)
        connection.putrequest('POST', '/analyse-history')
        connection.putheader('Content-Type', 'application/json')
        connection.putheader('Authorization', 'Bearer ' + TOKEN)
        connection.putheader('Content-Length', str(len(data)))
        connection.endheaders(data[:5])
        status, ack = self.post({'query_id': fixture['query_id']}, '/analyse-history/cancel')
        self.assertEqual((status, ack['status']), (202, 'cancellation-recorded'))
        connection.send(data[5:])
        with connection.getresponse() as response:
            body = json.load(response)
            self.assertEqual((response.status, body['code']), (409, 'analysis-cancelled'))
        self.assertEqual(self.history.sessions, [])
        self.assertEqual(self.post(fixture)[0], 409)
        finished, detail = self.post({'query_id': fixture['query_id']}, '/analyse-history/cancel')
        self.assertEqual((finished, detail['status']), (200, 'already-finished'))
        self.assertEqual(self.history.sessions, [])
        self.assertEqual(self.post({**fixture, 'query_id': 'fresh-query'})[0], 200)

    def test_early_cancellation_tracking_is_bounded_and_expires(self):
        self.start(retention=.3, query_limit=2)
        route = '/analyse-history/cancel'
        self.assertEqual(self.post({'query_id': 'early-one'}, route)[0], 202)
        self.assertEqual(self.post({'query_id': 'early-two'}, route)[0], 202)
        self.assertEqual(self.post({'query_id': 'early-one'}, route)[0], 202)
        self.assertEqual(self.post({'query_id': 'no-room'}, route)[0], 429)
        self.assertEqual(self.post({**game(), 'query_id': 'no-room'})[0], 429)
        self.assertEqual(self.history.sessions, [])
        time.sleep(.34)
        self.assertEqual(self.post({'query_id': 'no-room'}, route)[0], 202)

    def test_incomplete_body_hits_history_receipt_deadline(self):
        self.start()
        connection = http.client.HTTPConnection(self.base.removeprefix('http://'), timeout=2)
        self.addCleanup(connection.close)
        with patch('phone_gateway.HISTORY_BODY_TIMEOUT', .12):
            connection.putrequest('POST', '/analyse-history')
            connection.putheader('Content-Type', 'application/json')
            connection.putheader('Authorization', 'Bearer ' + TOKEN)
            connection.putheader('Content-Length', '20')
            connection.endheaders(b'{')
            with connection.getresponse() as reply:
                self.assertEqual(reply.status, 408)
                self.assertEqual(json.load(reply), {'error': 'Request body timed out'})
        self.assertEqual(self.history.sessions, [])

    def test_timeout_and_cancel_acknowledgement_cannot_count_as_end(self):
        self.start('ack-only', timeout=.35, grace=.15)
        started = time.monotonic()
        status, result = self.post(game())
        elapsed = time.monotonic() - started
        self.assertEqual((status, result['code']), (504, 'analysis-timed-out'))
        self.assertTrue(any(line.startswith('terminate ') for line in self.history.sessions[0].stderr_tail))
        self.assertLess(elapsed, 2)
        self.assertIsNotNone(self.history.sessions[0].process.poll())
        self.assertEqual(self.post({**game(), 'query_id': 'after-timeout'})[0], 200)
        self.assertEqual(len(self.history.sessions), 2)

    def test_unexpected_final_turn_is_gateway_error(self):
        self.start('wrong-turn')
        self.assertEqual(self.post(game())[0], 502)
        self.assertIsNotNone(self.history.sessions[0].process.poll())

    def test_native_error_is_reported_without_analysis(self):
        self.start('reject')
        status, body = self.post(game())
        self.assertEqual(status, 422)
        self.assertEqual(body, {'error': 'Engine denied test request'})


if __name__ == '__main__':
    if sys.argv[1:2] == ['--fake-engine']:
        fake_engine(sys.argv[2])
    else:
        unittest.main(verbosity=2)
