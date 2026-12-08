#!/usr/bin/env python3
"""Inspect local desktop prerequisites before starting the Go backend."""
from __future__ import annotations

import argparse
import hashlib
from importlib import metadata
from importlib.machinery import PathFinder
import json
import os
from pathlib import Path
import re
import stat
import sys

ROOT = Path(__file__).resolve().parents[1]
ACQUISITION = Path('backend/acquisition')
NETWORK = 'kata1-b18c384nbt-s9996604416-d4316597426.bin.gz'
KATAGO_SHA256 = '9d7a6afed8ff5b74894727e156f04f0cd36060a24824892008fbb6e0cba51f1d'
MOKU_SHA256 = '1cb25057bbc433f4db6838ce28a4dfa9c1ffb2d9b7e0d078aa437eb9ae79dc94'
HAND_MODELS = (
    ('palm_detection_mediapipe_2023feb.onnx',
     '78ff51c38496b7fc8b8ebdb6cc8c1abb02fa6c38427c6848254cdaba57fcce7c'),
    ('handpose_estimation_mediapipe_2023feb.onnx',
     'db0898ae717b76b075d9bf563af315b29562e11f8df5027a1ef07b02bef6d81c'),
)
# Distribution names and module files needed by the current photo/history routes.
PACKAGES = (
    ('NumPy', ('numpy',), ('numpy',)),
    ('Pillow', ('Pillow',), ('PIL.Image', 'PIL.ImageOps')),
    ('OpenCV', ('opencv-python-headless', 'opencv-python',
                'opencv-contrib-python-headless', 'opencv-contrib-python'), ('cv2',)),
    ('ONNX Runtime', ('onnxruntime', 'onnxruntime-gpu', 'onnxruntime-directml'),
     ('onnxruntime.capi._pybind_state',)),
)
SOURCES = (
    'tools/phone_gateway.py', 'tools/history_gateway.py',
    'tools/photo_recognition_gateway.py',
    'backend/acquisition/interface/katago_input.py',
    'backend/acquisition/integration_round/local_server.py',
    'backend/acquisition/integration_round/katago_session.py',
    'backend/acquisition/integration_round/hand_check.py',
    'backend/acquisition/rgb_round/accelerator/runtime_options.py',
    'backend/acquisition/rgb_round/corners/propose.py',
    'backend/acquisition/rgb_round/code/moku_recognizer.py',
    'backend/acquisition/rgb_round/code/moku_composite.py',
    'backend/acquisition/rgb_round/code/moku_variants.py',
    'backend/acquisition/rgb_round/code/runtime_dependencies.py',
    'backend/acquisition/rgb_round/code/weak_evidence_export.py',
    'backend/acquisition/rgb_round/code/hand_detection/hands.py',
    'backend/acquisition/rgb_round/code/hand_detection/integration.py',
    'backend/acquisition/rgb_round/models/hand_detection/provenance.json',
    'backend/acquisition/rgb_round/models/hand_detection/palm_detection_mediapipe_mp_palmdet.py',
    'backend/acquisition/rgb_round/models/hand_detection/handpose_estimation_mediapipe_mp_handpose.py',
)
INSTALL_ACTION = ('Use the Python environment that starts the backend. Install its '
                  'dependencies from requirements-backend.txt; see docs/backend-setup.md.')
NEXT_STEP = ('Start the services using '
             'docs/backend-setup.md to check library loading, model loading and hardware support.')


def check(name, status, message, action=''):
    return dict(name=name, status=status, message=message, action=action)


def module_file_found(name, search_path=None):
    """Find nested module files without executing parent package code."""
    locations = list(sys.path if search_path is None else search_path)
    parts = name.split('.')
    for index in range(len(parts)):
        spec = PathFinder.find_spec('.'.join(parts[:index + 1]), locations)
        if spec is None:
            return False
        if index == len(parts) - 1:
            return spec.loader is not None
        if spec.submodule_search_locations is None:
            return False
        locations = list(spec.submodule_search_locations)
    return False


def inspect_packages(pins, search_path=None):
    results = []
    for label, distributions, modules in PACKAGES:
        found, damaged = [], False
        for distribution in distributions:
            try:
                version = metadata.version(distribution)
                if not isinstance(version, str) or not re.fullmatch(r'[0-9][0-9A-Za-z.!+_-]{0,63}', version):
                    raise ValueError('Invalid version metadata')
                found.append((distribution, version))
            except metadata.PackageNotFoundError:
                continue
            except (OSError, ValueError, KeyError, TypeError):
                damaged = True
        if damaged:
            results.append(check(label, 'error', 'Installed package metadata is unreadable.', INSTALL_ACTION))
        elif not found:
            results.append(check(label, 'error', 'Package metadata is missing in this Python environment.', INSTALL_ACTION))
        elif len(found) > 1:
            names = ', '.join(name for name, _ in found)
            results.append(check(label, 'error', 'Overlapping distributions are installed: ' + names + '.',
                                 'Use a clean environment with one ' + label + ' distribution. ' + INSTALL_ACTION))
        else:
            try:
                missing = [module for module in modules if not module_file_found(module, search_path)]
            except (OSError, ValueError, KeyError, ImportError):
                missing = list(modules)
            if missing:
                results.append(check(label, 'error', 'Required module files were not found: ' + ', '.join(missing) + '.', INSTALL_ACTION))
                continue
            distribution, version = found[0]
            expected = pins.get(distributions[0].lower())
            differs = expected and (version != expected or distribution != distributions[0])
            message = f'{distribution} {version}: package metadata and module files found.'
            action = ''
            if differs:
                message += ' This differs from requirements-backend.txt.'
                action = 'Check this environment when starting the backend, or recreate the recorded environment.'
            results.append(check(label, 'warning' if differs else 'ok', message, action))
    return results


def inspect_file(name, path, action, *, expected_hash=None, verify_hashes=False, executable=False):
    try:
        path = Path(path).expanduser()
        info = path.stat()
        if not stat.S_ISREG(info.st_mode):
            return check(name, 'error', 'Expected a regular file.', action)
        if info.st_size == 0:
            return check(name, 'error', 'File is empty.', action)
        with path.open('rb') as stream:
            stream.read(1)
            if verify_hashes and expected_hash:
                stream.seek(0)
                digest = hashlib.sha256()
                for chunk in iter(lambda: stream.read(1024 * 1024), b''):
                    digest.update(chunk)
                if digest.hexdigest() != expected_hash:
                    return check(name, 'error', 'SHA-256 differs from the required model.', action)
        if executable and os.name != 'nt' and not os.access(path, os.X_OK):
            return check(name, 'error', 'File has no execute permission.',
                         'Grant execute permission to the selected KataGo file, then rerun this check.')
    except FileNotFoundError:
        return check(name, 'error', 'File is missing.', action)
    except (OSError, ValueError, RuntimeError):
        return check(name, 'error', 'File could not be read. Check the path and read permission.', action)
    message = 'File is readable.'
    if verify_hashes and expected_hash:
        message += ' SHA-256 matches the required model.'
    return check(name, 'ok', message)


def read_small_text(path):
    with path.open('rb') as stream:
        raw = stream.read(65537)
    if len(raw) > 65536:
        raise ValueError('Text file exceeds inspection limit')
    return raw.decode('utf-8')


def inspect_setup(*, root=ROOT, home=None, history_binary=None, history_model=None,
                  verify_hashes=False, search_path=None, python_version=None):
    root, home = Path(root), Path.home() if home is None else Path(home)
    version = tuple(sys.version_info[:2] if python_version is None else python_version)
    supported = (3, 11) <= version <= (3, 13)
    results = [check('Python', 'ok' if supported else 'error',
                     f'Running Python {version[0]}.{version[1]}.',
                     '' if supported else 'Use Python 3.11–3.13 for this backend; the recorded environment used Python 3.12.')]
    pins = {}
    try:
        for line in read_small_text(root / 'requirements-backend.txt').splitlines():
            line = line.partition('#')[0].strip()
            if not line:
                continue
            match = re.fullmatch(r'([A-Za-z0-9._-]+)==([0-9][0-9A-Za-z.!+_-]*)', line)
            if not match or match[1].lower() in pins:
                raise ValueError('Unsupported or duplicate requirements entry')
            pins[match[1].lower()] = match[2]
        if not all(distributions[0].lower() in pins for _, distributions, _ in PACKAGES):
            raise ValueError('Missing requirement')
        results.append(check('Recorded dependencies', 'ok', 'requirements-backend.txt contains the backend version pins.'))
    except (OSError, ValueError):
        results.append(check('Recorded dependencies', 'error', 'requirements-backend.txt is missing, unreadable or has invalid entries.',
                             'Restore requirements-backend.txt from this source edition.'))
    results.extend(inspect_packages(pins, search_path))
    for source in SOURCES:
        results.append(inspect_file(source, root / source, 'Restore this file from the source edition.'))
    config = root / ACQUISITION / 'integration_round/trained_engine.cfg'
    result = inspect_file('KataGo configuration', config, 'Restore backend/acquisition/integration_round/trained_engine.cfg.')
    if result['status'] == 'ok':
        try:
            values = {}
            for line in read_small_text(config).splitlines():
                active = line.partition('#')[0].strip()
                if '=' in active:
                    key, value = (part.strip() for part in active.split('=', 1))
                    values.setdefault(key, []).append(value)
            if values.get('reportAnalysisWinratesAs') != ['BLACK'] or values.get('maxVisits') != ['32']:
                result = check('KataGo configuration', 'error', 'Expected one active reportAnalysisWinratesAs = BLACK and maxVisits = 32.',
                               'Restore the trained_engine.cfg settings used by the phone workflow.')
            else:
                result['message'] = 'BLACK perspective and 32-visit defaults are set.'
        except (OSError, ValueError):
            result = check('KataGo configuration', 'error', 'Configuration text could not be inspected.',
                           'Restore a UTF-8 trained_engine.cfg from this source edition.')
    results.append(result)
    cache = home / '.cache/go-acquisition'
    binary = Path(history_binary) if history_binary is not None else cache / 'katago-v1.18.2/katago'
    model = Path(history_model) if history_model is not None else cache / 'katago13-official-model' / NETWORK
    results.append(inspect_file('KataGo executable (--history-binary)', binary,
                               'Set --history-binary PATH to a KataGo executable built for your operating system and architecture; see docs/backend-setup.md.', executable=True))
    models = [('KataGo b18 network (--history-model)', model, KATAGO_SHA256,
               'Provide the pinned b18 network and set --history-model PATH; see docs/backend-setup.md.'),
              ('Moku-v4 model', cache / 'moku-v4/model.onnx', MOKU_SHA256,
               'Place the pinned Moku model at ~/.cache/go-acquisition/moku-v4/model.onnx; see docs/backend-setup.md.')]
    for filename, digest in HAND_MODELS:
        location = ACQUISITION / 'rgb_round/models/hand_detection' / filename
        models.append((filename, root / location, digest,
                       f'Place the pinned model at {location.as_posix()}; see docs/backend-setup.md.'))
    for label, path, digest, action in models:
        results.append(inspect_file(label, path, action, expected_hash=digest, verify_hashes=verify_hashes))
    return dict(ok=not any(item['status'] == 'error' for item in results),
                mode='offline', hash_verification_requested=verify_hashes,
                checks=results, next_step=NEXT_STEP)


def main(argv=None):
    parser = argparse.ArgumentParser(description=(
        'Inspect desktop backend files, package metadata and settings offline. '
        'Run with the Python environment you use for the backend.'),
        epilog=('The checker reads local files without importing ML libraries or starting the engine. '
                'Exit status: 0 = local checks passed; 1 = items need attention; 2 = invalid arguments. '
                'Setup instructions: docs/backend-setup.md.'), allow_abbrev=False)
    parser.add_argument('--history-binary', type=Path, metavar='PATH',
                        help='inspect this KataGo executable; pass the same path to the gateway (default: ~/.cache/go-acquisition/katago-v1.18.2/katago)')
    parser.add_argument('--history-model', type=Path, metavar='PATH',
                        help='inspect this b18 network; pass the same path to the gateway (default: the pinned network in ~/.cache/go-acquisition/katago13-official-model/)')
    parser.add_argument('--verify-hashes', action='store_true',
                        help='read all local model bytes and compare their SHA-256 values with the pinned models')
    parser.add_argument('--json', action='store_true', help='print the inspection report as JSON')
    args = parser.parse_args(argv)
    report = inspect_setup(history_binary=args.history_binary, history_model=args.history_model,
                           verify_hashes=args.verify_hashes)
    if args.json:
        print(json.dumps(report, indent=2))
    else:
        print('Desktop backend setup (offline)')
        printed_actions = set()
        source_count = sum(item['name'] in SOURCES and item['status'] == 'ok'
                           for item in report['checks'])
        print(f'Backend source files: {source_count}/{len(SOURCES)} readable.')
        for item in report['checks']:
            if item['name'] in SOURCES and item['status'] == 'ok':
                continue
            print(f"{item['name']}: {item['message']}")
            if item['action'] and item['action'] not in printed_actions:
                print('  ' + item['action'])
                printed_actions.add(item['action'])
        print('\nLocal checks passed.' if report['ok'] else '\nSetup needs attention.')
        if not args.verify_hashes:
            print('Use --verify-hashes to compare local model files with the pinned SHA-256 values.')
        print(report['next_step'])
    return 0 if report['ok'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
