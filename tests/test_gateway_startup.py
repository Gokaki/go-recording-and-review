"""Check gateway configuration errors without loading models or real tokens."""
import contextlib
import io
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import Mock, patch

TOOLS = Path(__file__).resolve().parents[1] / 'tools'
sys.path.insert(0, str(TOOLS))
import phone_gateway as gateway

TOKEN = 'controlled-test-token'


class GatewayStartup(unittest.TestCase):
    def cli(self, *args):
        return subprocess.run([sys.executable, '-B', str(TOOLS / 'phone_gateway.py'), *args],
                              capture_output=True, text=True, timeout=5)

    def assert_usage_error(self, result, advice):
        self.assertEqual(result.returncode, 2, result.stdout + result.stderr)
        self.assertIn(advice, result.stderr)
        self.assertNotIn('Traceback', result.stderr)
        self.assertNotIn('Gateway listening', result.stdout)

    def test_invalid_ports_fail_before_binding(self):
        for port in ('-1', '65536'):
            with self.subTest(port=port):
                self.assert_usage_error(self.cli('--port', port), 'Set --port')
        with patch.object(gateway.GatewayServer, 'server_bind') as bind:
            for port in (-1, 65536, True, '8766'):
                with self.assertRaisesRegex(ValueError, 'Set --port'):
                    gateway.create_server(port=port, token=TOKEN)
            bind.assert_not_called()

    def test_invalid_backend_urls_fail_before_binding(self):
        for backend in ('https://127.0.0.1', 'http://127.0.0.1:bad',
                        'http://127.0.0.1:65536', 'http://127.0.0.1:0',
                        'http://[::1', 'http://127.0.0.1/api'):
            with self.subTest(backend=backend):
                self.assert_usage_error(self.cli('--backend', backend), 'Set --backend')

    def test_unreadable_and_non_utf8_token_files_have_useful_errors(self):
        with tempfile.TemporaryDirectory(prefix='go-startup-') as directory:
            self.assert_usage_error(self.cli('--token-file', directory), 'Cannot read --token-file')
            token = Path(directory) / 'invalid-encoding'
            token.write_bytes(b'\xff\xfe')
            self.assert_usage_error(self.cli('--token-file', str(token)), 'readable UTF-8 text file')
            self.assertEqual(token.read_bytes(), b'\xff\xfe')

    def test_invalid_tokens_are_rejected_without_printing_or_replacing_them(self):
        with tempfile.TemporaryDirectory(prefix='go-startup-') as directory:
            token = Path(directory) / 'fixture-token'
            for value in ('', 'short', 'fixture-token-\u00e9', 'fixture token with spaces'):
                with self.subTest(value=value):
                    token.write_text(value, encoding='utf-8')
                    result = self.cli('--port', '0', '--token-file', str(token))
                    self.assert_usage_error(result, '12–256 printable ASCII characters')
                    if value:
                        self.assertNotIn(value, result.stdout + result.stderr)
                    self.assertEqual(token.read_text(encoding='utf-8'), value)

    def test_bind_failure_closes_history_and_reports_the_options(self):
        history = Mock()
        with patch.object(gateway, 'HistoryAnalysis', return_value=history):
            with patch.object(gateway.GatewayServer, 'server_bind', side_effect=OSError('fixture busy')):
                with contextlib.redirect_stderr(io.StringIO()) as errors:
                    with self.assertRaises(SystemExit) as caught:
                        gateway.main(['--port', '0'])
        self.assertEqual(caught.exception.code, 2)
        self.assertIn('Check --host and choose an available --port', errors.getvalue())
        history.close.assert_called_once()

    def test_token_save_failure_closes_server_before_reporting(self):
        server = Mock()
        server.token = TOKEN
        with tempfile.TemporaryDirectory(prefix='go-startup-') as directory:
            token = Path(directory) / 'new-token'
            with patch.object(gateway, 'create_server', return_value=server):
                with patch.object(Path, 'write_text', side_effect=PermissionError('fixture denied')):
                    with contextlib.redirect_stderr(io.StringIO()) as errors:
                        with self.assertRaises(SystemExit) as caught:
                            gateway.main(['--token-file', str(token)])
            self.assertFalse(token.exists())
        self.assertEqual(caught.exception.code, 2)
        self.assertIn('Choose a writable file', errors.getvalue())
        server.server_close.assert_called_once()
        server.serve_forever.assert_not_called()

    def test_valid_loopback_configuration_binds_without_loading_an_engine(self):
        with patch.object(gateway.HistoryAnalysis, '_get_session', side_effect=AssertionError('model loading forbidden')) as load:
            server = gateway.create_server(port=0, backend='http://127.0.0.1:8765/', token=TOKEN)
            try:
                self.assertGreater(server.server_port, 0)
                self.assertEqual(server.backend, 'http://127.0.0.1:8765')
                handler = object.__new__(gateway.Handler)
                handler.headers = {'Authorization': 'Bearer ' + TOKEN}
                handler.server = server
                self.assertTrue(handler.auth())
                handler.headers['Authorization'] = 'Bearer wrong'
                self.assertFalse(handler.auth())
                handler.headers['Authorization'] = 'Bearer fixture-token-\u00e9'
                self.assertFalse(handler.auth())
            finally:
                server.server_close()
            load.assert_not_called()


if __name__ == '__main__':
    unittest.main()
