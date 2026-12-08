"""Bounded gateway resource settings, using a Python child instead of KataGo."""

import contextlib
import hashlib
import io
import json
import subprocess
import sys
import tempfile
import unittest
from email.message import Message
from types import SimpleNamespace
from urllib.error import URLError
from pathlib import Path
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
import history_gateway  # noqa: E402
import phone_gateway  # noqa: E402

REAL_POPEN = subprocess.Popen
FAKE_MODEL = b'Controlled resource test fixture. This is not a neural network.'


def automatic_game():
    return {
        'query_id': 'resource-test', 'record_revision': 1, 'selected_turn': 0,
        'analysis_origin': 'automatic-recording',
        'record': {
            'schema_version': 2, 'kind': 'go-game',
            'id': 'd523a5df-02d6-48e6-a460-2299ae8e1345', 'revision': 1,
            'coordinate_system': 'top-left-row-major', 'board_size': 9,
            'rules': 'japanese', 'komi': 6.5, 'initial_player': 'B',
            'initial_states': [0] * 81, 'current_states': [0] * 81,
            'moves': [], 'reviewed': False, 'player_to_move': 'B',
        },
    }


def fake_engine(argv):
    """Echo actual forwarded arguments and JSON, without opening any model."""
    for line in sys.stdin:
        request = json.loads(line)
        print(json.dumps({
            'id': request['id'], 'turnNumber': request['analyzeTurns'][0],
            'isDuringSearch': False, 'rootInfo': {'visits': 32}, 'moveInfos': [],
            'test_argv': argv, 'test_request': request,
        }), flush=True)


class ResourceConfigurationTests(unittest.TestCase):
    def run_fake(self, search_threads=None):
        with tempfile.TemporaryDirectory(prefix='go-resource-test-') as directory:
            model = (Path(directory) / 'fixture model.bin.gz').resolve()
            model.write_bytes(FAKE_MODEL)
            kwargs = {} if search_threads is None else {'search_threads': search_threads}
            service = history_gateway.HistoryAnalysis(sys.executable, model, **kwargs)
            launched = []

            def launch(argv, **options):
                launched.append(list(argv))
                # The real transport's Popen call supplies argv. Forward that
                # same list to a controlled Python child for inspection there.
                return REAL_POPEN([
                    sys.executable, '-B', str(Path(__file__).resolve()),
                    '--fake-engine', *argv,
                ], **options)

            with patch.object(history_gateway, 'MODEL_SHA256', hashlib.sha256(FAKE_MODEL).hexdigest()):
                with patch('katago_session.subprocess.Popen', side_effect=launch):
                    try:
                        result = service.analyse(automatic_game())
                    finally:
                        service.close()
            self.assertEqual(len(launched), 1)
            self.assertEqual(result['analyses'][0]['test_argv'], launched[0])
            self.assertEqual(result['analyses'][0]['test_request'], result['input_request'])
            return result, launched[0], model

    def assert_protocol_unchanged(self, result):
        request = result['input_request']
        self.assertEqual(request['maxVisits'], 32)
        self.assertEqual(request['overrideSettings'], {'reportAnalysisWinratesAs': 'BLACK'})
        self.assertEqual(request['analyzeTurns'], [0])
        self.assertEqual(result['value_perspective'], 'BLACK')
        self.assertEqual(result['engine_model'], history_gateway.MODEL)
        self.assertEqual(result['input_mode'], 'automatic-game-history')
        self.assertEqual(result['analyses'][0]['rootInfo']['visits'], 32)

    def test_default_launch_and_query_are_unchanged(self):
        result, argv, model = self.run_fake()
        self.assertEqual(argv, [str(Path(sys.executable).resolve()), 'analysis', '-config',
                                str(history_gateway.CONFIG), '-model', str(model)])
        self.assert_protocol_unchanged(result)

    def test_explicit_thread_counts_reach_the_engine_child(self):
        for count in (1, 2, 4):
            with self.subTest(search_threads=count):
                result, argv, model = self.run_fake(count)
                expected = [str(Path(sys.executable).resolve()), 'analysis', '-config',
                            str(history_gateway.CONFIG), '-model', str(model)]
                if count != 1:
                    expected += ['-override-config', f'numSearchThreadsPerAnalysisThread={count}']
                self.assertEqual(argv, expected)
                self.assert_protocol_unchanged(result)

    def test_invalid_constructor_values_fail_before_process_or_file_access(self):
        for value in (0, -1, 5, 65, 4096, True, False, 1.5, '2', None):
            with self.subTest(value=value):
                with patch('katago_session.subprocess.Popen') as launch:
                    with patch.object(Path, 'is_file') as inspect_file:
                        with self.assertRaisesRegex(ValueError, 'search_threads.*1.*4'):
                            history_gateway.HistoryAnalysis(search_threads=value)
                launch.assert_not_called()
                inspect_file.assert_not_called()

    def test_custom_threads_retain_model_digest_check(self):
        with tempfile.TemporaryDirectory(prefix='go-resource-test-') as directory:
            model = Path(directory) / 'wrong-model.bin.gz'
            model.write_bytes(FAKE_MODEL)
            service = history_gateway.HistoryAnalysis(sys.executable, model, search_threads=2)
            with patch('katago_session.subprocess.Popen') as launch:
                try:
                    with self.assertRaisesRegex(history_gateway.ProtocolError, 'SHA-256'):
                        service.analyse(automatic_game())
                finally:
                    service.close()
            launch.assert_not_called()

    def test_unavailable_photo_analysis_points_to_the_existing_server_command(self):
        handler = object.__new__(phone_gateway.Handler)
        payload = json.dumps({'observation': {'reviewed': True}}).encode()
        handler.path = '/analyse'
        handler.headers = Message()
        handler.headers['Content-Type'] = 'application/json'
        handler.headers['Content-Length'] = str(len(payload))
        handler.headers['Authorization'] = 'Bearer controlled-test-token'
        handler.rfile = io.BytesIO(payload)
        handler.connection = Mock()
        slot = Mock()
        slot.acquire.return_value = True
        handler.server = SimpleNamespace(token='controlled-test-token', slots=slot,
                                         backend='http://127.0.0.1:8765')
        handler.send = Mock()
        with patch.object(phone_gateway, 'urlopen', side_effect=URLError('fixture unavailable')):
            handler.do_POST()
        status, body = handler.send.call_args.args
        self.assertEqual(status, 502)
        self.assertIn('backend/acquisition/integration_round/local_server.py', body['error'])
        self.assertIn('docs/backend-setup.md', body['error'])
        self.assertNotIn('run_demo.py', body['error'])
        slot.release.assert_called_once()

    def test_help_explains_the_thread_limit_and_setup(self):
        reply = subprocess.run([
            sys.executable, '-B', str(Path(phone_gateway.__file__)), '--help',
        ], capture_output=True, text=True, timeout=5)
        self.assertEqual(reply.returncode, 0)
        text = ' '.join(reply.stdout.split())
        self.assertIn('--history-search-threads', text)
        self.assertIn('1 through 4', text)
        self.assertIn('default: 1', text)
        self.assertIn('32 visits', text)
        self.assertIn('docs/backend-setup.md', text)
        self.assertNotIn('Gateway listening', text)

    def test_cli_forwards_threads_into_history_service(self):
        for args, expected in (([], 1), (['--history-search-threads', '4'], 4)):
            with self.subTest(args=args):
                with patch.object(phone_gateway, 'HistoryAnalysis') as history:
                    with patch.object(phone_gateway, 'create_server') as create:
                        create.return_value.serve_forever.side_effect = KeyboardInterrupt
                        with contextlib.redirect_stdout(io.StringIO()):
                            phone_gateway.main(args)
                history.assert_called_once_with(history_gateway.DEFAULT_BINARY,
                                                history_gateway.DEFAULT_MODEL,
                                                search_threads=expected)
                self.assertIs(create.call_args.kwargs['history'], history.return_value)
                create.return_value.server_close.assert_called_once()

    def test_cli_rejects_invalid_values_before_server_or_token_write(self):
        for value in ('0', '-1', '5', '65', '1.5', 'many', 'true', '2,nnMaxBatchSize=99'):
            with self.subTest(value=value):
                with tempfile.TemporaryDirectory(prefix='go-resource-test-') as directory:
                    token = Path(directory) / 'must-not-be-written'
                    reply = subprocess.run([
                        sys.executable, '-B', str(Path(phone_gateway.__file__)),
                        '--history-search-threads', value, '--token-file', str(token),
                    ], capture_output=True, text=True, timeout=5)
                    self.assertEqual(reply.returncode, 2)
                    self.assertIn('search_threads must be an integer from 1 through 4', reply.stderr)
                    self.assertFalse(token.exists())
                    self.assertNotIn('Gateway listening', reply.stdout)


if __name__ == '__main__':
    if sys.argv[1:2] == ['--fake-engine']:
        fake_engine(sys.argv[2:])
    else:
        unittest.main()
