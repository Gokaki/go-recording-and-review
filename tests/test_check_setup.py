"""Offline setup fixtures: no installed ML packages, engine or weights required."""
import ast
from contextlib import redirect_stdout, redirect_stderr
import hashlib
from importlib import metadata
import io
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
import check_setup as checker


class SetupChecks(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name) / 'repository'
        self.home = Path(self.temp.name) / 'home'
        self.modules = Path(self.temp.name) / 'packages'
        self.versions = {'numpy': '2.3.5', 'Pillow': '12.3.0',
                         'opencv-python-headless': '4.13.0.92', 'onnxruntime': '1.31.1'}
        for source in checker.SOURCES:
            self.put(self.root / source, b'# fixture source, never executed\n')
        self.config = self.root / checker.ACQUISITION / 'integration_round/trained_engine.cfg'
        self.put(self.config, b'maxVisits = 32\nreportAnalysisWinratesAs = BLACK\n')
        pins = ''.join(f'{name}=={version}\n' for name, version in self.versions.items())
        self.put(self.root / 'requirements-backend.txt', pins.encode())
        self.binary = self.home / '.cache/go-acquisition/katago-v1.18.2/katago'
        self.put(self.binary, b'#!/not/an/engine\nDO NOT EXECUTE\n')
        self.binary.chmod(0o700)
        self.models = [self.home / '.cache/go-acquisition/katago13-official-model' / checker.NETWORK,
                       self.home / '.cache/go-acquisition/moku-v4/model.onnx']
        self.models += [self.root / checker.ACQUISITION / 'rgb_round/models/hand_detection' / name
                        for name, _ in checker.HAND_MODELS]
        for path in self.models:
            self.put(path, b'fixture model bytes')
        for relative in ('numpy/__init__.py', 'PIL/__init__.py', 'PIL/Image.py', 'PIL/ImageOps.py',
                         'cv2.py', 'onnxruntime/__init__.py', 'onnxruntime/capi/__init__.py',
                         'onnxruntime/capi/_pybind_state.py'):
            self.put(self.modules / relative, b'raise RuntimeError("Package code must stay unloaded")\n')
        patcher = mock.patch.object(checker.metadata, 'version', side_effect=self.package_version)
        patcher.start()
        self.addCleanup(patcher.stop)

    @staticmethod
    def put(path, data):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)

    def package_version(self, name):
        if name not in self.versions:
            raise metadata.PackageNotFoundError(name)
        result = self.versions[name]
        if isinstance(result, Exception):
            raise result
        return result

    def inspect(self, **options):
        return checker.inspect_setup(root=self.root, home=self.home,
                                     search_path=[str(self.modules)], python_version=(3, 12), **options)

    @staticmethod
    def named(report, name):
        return next(item for item in report['checks'] if item['name'] == name)

    def test_complete_static_fixture_does_not_run_or_import(self):
        before = set(sys.modules)
        with mock.patch.object(subprocess, 'Popen', side_effect=AssertionError('engine execution')), \
                mock.patch.object(socket, 'socket', side_effect=AssertionError('network access')), \
                mock.patch.object(checker.hashlib, 'sha256', side_effect=AssertionError('default full hashing')):
            report = self.inspect()
        self.assertTrue(report['ok'], report)
        self.assertFalse(report['hash_verification_requested'])
        self.assertEqual([], [name for name in set(sys.modules) - before
                              if name.split('.')[0] in ('numpy', 'PIL', 'cv2', 'onnxruntime')])

    def test_sparse_environment_collects_all_missing_packages(self):
        self.versions.clear()
        report = self.inspect()
        self.assertFalse(report['ok'])
        for name, _, _ in checker.PACKAGES:
            item = self.named(report, name)
            self.assertEqual('error', item['status'])
            self.assertIn('requirements-backend.txt', item['action'])
        self.assertEqual('ok', self.named(report, 'KataGo configuration')['status'])

    def test_namespace_without_image_is_not_accepted(self):
        # A namespace-only PIL exists, but the Image files are elsewhere.
        namespace = Path(self.temp.name) / 'namespace'
        (namespace / 'PIL').mkdir(parents=True)
        self.assertFalse(checker.module_file_found('PIL.Image', [str(namespace)]))
        with mock.patch.object(checker, 'module_file_found', wraps=checker.module_file_found) as lookup:
            report = checker.inspect_packages({}, [str(namespace)])
        self.assertEqual('error', self.named({'checks': report}, 'Pillow')['status'])
        self.assertTrue(lookup.called)
        self.assertIn('PIL.Image', self.named({'checks': report}, 'Pillow')['message'])

    def test_unreadable_metadata_continues_and_does_not_echo_exception(self):
        self.versions['Pillow'] = OSError('sensitive fixture contents')
        report = self.inspect()
        self.assertEqual('error', self.named(report, 'Pillow')['status'])
        self.assertEqual('ok', self.named(report, 'ONNX Runtime')['status'])
        self.assertNotIn('sensitive fixture contents', json.dumps(report))

    def test_variant_collisions_and_different_versions(self):
        self.versions['onnxruntime-gpu'] = '1.31.1'
        self.versions['opencv-python'] = '4.13.0.92'
        self.versions['numpy'] = '2.4.0'
        report = self.inspect()
        self.assertEqual('error', self.named(report, 'ONNX Runtime')['status'])
        self.assertEqual('error', self.named(report, 'OpenCV')['status'])
        self.assertEqual('warning', self.named(report, 'NumPy')['status'])

    def test_single_alternative_variant_is_advisory(self):
        self.versions.pop('onnxruntime')
        self.versions['onnxruntime-gpu'] = '1.31.1'
        report = self.inspect()
        self.assertTrue(report['ok'])
        self.assertEqual('warning', self.named(report, 'ONNX Runtime')['status'])

    def test_invalid_metadata_version_is_contained(self):
        self.versions['numpy'] = 'token=private-value\n'
        report = self.inspect()
        self.assertEqual('error', self.named(report, 'NumPy')['status'])
        self.assertNotIn('private-value', json.dumps(report))

    def test_missing_empty_directory_and_unreadable_files(self):
        missing = self.root / 'absent.onnx'
        empty = self.root / 'empty.onnx'
        self.put(empty, b'')
        for path, expected in [(missing, 'missing'), (empty, 'empty'), (self.root, 'regular')]:
            result = checker.inspect_file('Fixture', path, 'Supply the pinned file.')
            self.assertEqual('error', result['status'])
            self.assertIn(expected, result['message'])
        with mock.patch.object(Path, 'open', side_effect=PermissionError('fixture secret')):
            result = checker.inspect_file('Fixture', self.models[0], 'Make the file readable.')
        self.assertIn('File could not be read.', result['message'])
        self.assertNotIn('fixture secret', json.dumps(result))

    @unittest.skipIf(os.name == 'nt', 'POSIX execute permission')
    def test_execute_permission_and_override_paths(self):
        selected = self.root / 'custom engine'
        self.put(selected, b'not executed')
        selected.chmod(0o600)
        report = self.inspect(history_binary=selected, history_model=self.models[0])
        item = self.named(report, 'KataGo executable (--history-binary)')
        self.assertEqual('error', item['status'])
        self.assertIn('execute permission', item['message'])
        selected.chmod(0o700)
        self.assertTrue(self.inspect(history_binary=selected, history_model=self.models[0])['ok'])

    def test_unexpandable_path_is_reported(self):
        with mock.patch.object(Path, 'expanduser', side_effect=RuntimeError('private path')):
            result = checker.inspect_file('Selected model', Path('~missing/model'), 'Check the selected path.')
        self.assertEqual('error', result['status'])
        self.assertNotIn('private path', json.dumps(result))

    def test_opt_in_hashes_match_and_mismatch(self):
        expected = hashlib.sha256(b'fixture model bytes').hexdigest()
        hands = tuple((name, expected) for name, _ in checker.HAND_MODELS)
        with mock.patch.object(checker, 'KATAGO_SHA256', expected), \
                mock.patch.object(checker, 'MOKU_SHA256', expected), \
                mock.patch.object(checker, 'HAND_MODELS', hands):
            self.assertTrue(self.inspect(verify_hashes=True)['ok'])
            self.put(self.models[1], b'incorrect bytes')
            report = self.inspect(verify_hashes=True)
        self.assertFalse(report['ok'])
        self.assertIn('SHA-256 differs', self.named(report, 'Moku-v4 model')['message'])

    def test_config_comments_duplicates_missing_and_non_utf8(self):
        for raw, valid in [(b'# maxVisits = 99\nmaxVisits = 32 # default\nreportAnalysisWinratesAs = BLACK\n', True),
                           (b'maxVisits = 32\nreportAnalysisWinratesAs = BLACK\nreportAnalysisWinratesAs = WHITE\n', False),
                           (b'maxVisits = 32\n', False), (b'\xff', False)]:
            with self.subTest(raw=raw):
                self.put(self.config, raw)
                item = self.named(self.inspect(), 'KataGo configuration')
                self.assertEqual('ok' if valid else 'error', item['status'])

    def test_unsupported_python_and_incomplete_requirements(self):
        report = checker.inspect_setup(root=self.root, home=self.home,
                                      search_path=[str(self.modules)], python_version=(3, 15))
        self.assertEqual('error', self.named(report, 'Python')['status'])
        self.put(self.root / 'requirements-backend.txt', b'numpy==2.3.5\n')
        self.assertEqual('error', self.named(self.inspect(), 'Recorded dependencies')['status'])

    def test_no_credentials_or_environment_dump(self):
        self.put(self.root / 'gateway-token.txt', b'private token fixture')
        with mock.patch.dict(os.environ, {'GO_TOKEN': 'environment secret fixture'}):
            report = self.inspect()
        text = json.dumps(report)
        self.assertNotIn('private token fixture', text)
        self.assertNotIn('environment secret fixture', text)
        self.assertNotIn(str(self.root), text)
        self.assertNotIn(str(self.home), text)

    def test_cli_help_json_and_exit_status(self):
        with redirect_stdout(io.StringIO()) as output, self.assertRaises(SystemExit) as exit_info:
            checker.main(['--help'])
        self.assertEqual(0, exit_info.exception.code)
        self.assertIn('--verify-hashes', output.getvalue())
        fixture = self.inspect()
        for ok, expected in [(True, 0), (False, 1)]:
            fixture['ok'] = ok
            with mock.patch.object(checker, 'inspect_setup', return_value=fixture), redirect_stdout(io.StringIO()) as output:
                self.assertEqual(expected, checker.main(['--json']))
            self.assertEqual(ok, json.loads(output.getvalue())['ok'])
        with redirect_stderr(io.StringIO()), self.assertRaises(SystemExit) as exit_info:
            checker.main(['--unknown-option'])
        self.assertEqual(2, exit_info.exception.code)

    def test_pinned_identities_match_source_without_importing_backend(self):
        for relative, name, expected in [
            ('tools/history_gateway.py', 'MODEL_SHA256', checker.KATAGO_SHA256),
            ('tools/history_gateway.py', 'MODEL', checker.NETWORK),
            ('backend/acquisition/rgb_round/code/moku_recognizer.py', 'MODEL_SHA256', checker.MOKU_SHA256),
        ]:
            tree = ast.parse((checker.ROOT / relative).read_text())
            value = next(node.value.value for node in tree.body if isinstance(node, ast.Assign)
                         and isinstance(node.value, ast.Constant)
                         and any(isinstance(target, ast.Name) and target.id == name for target in node.targets))
            self.assertEqual(expected, value)
        hand = checker.ROOT / checker.ACQUISITION / 'rgb_round/models/hand_detection/provenance.json'
        self.assertEqual(dict(checker.HAND_MODELS),
                         {item['file']: item['sha256'] for item in json.loads(hand.read_text())['models']})


if __name__ == '__main__':
    unittest.main()
