"""Local board recognition and KataGo snapshot-analysis API."""
import argparse
import base64
import binascii
import json
import hashlib
import re
import sys
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from katago_session import KataGoSession, ProtocolError

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'interface'))
from katago_input import snapshot_request


def strict_json(data):
    def pairs(items):
        result = {}
        for key, value in items:
            if key in result:
                raise ValueError('Duplicate JSON key: ' + key)
            result[key] = value
        return result
    def constant(value):
        raise ValueError('Nonfinite JSON number: ' + value)
    return json.loads(data, object_pairs_hook=pairs, parse_constant=constant)


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, '.mjs': 'text/javascript'}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_message(self, *args):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def reply(self, status, body):
        payload = (json.dumps(body, allow_nan=False) + '\n').encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_POST(self):
        # The source edition exposes only the current mobile workflow routes.
        if self.path not in ('/api/analyse', '/api/recognize','/api/corners'):
            self.reply(404, {'error': 'Unknown endpoint'}); return
        port = self.server.server_address[1]
        hosts = {f'127.0.0.1:{port}', f'localhost:{port}'}
        origins = {f'http://{host}' for host in hosts}
        if self.headers.get('Host') not in hosts or (
                self.headers.get('Origin') is not None and self.headers['Origin'] not in origins):
            self.reply(403, {'error': 'Use the local reviewer origin'}); return
        if self.headers.get_content_type() != 'application/json':
            self.reply(415, {'error': 'Use application/json'}); return
        try:
            size = int(self.headers.get('Content-Length', '0'))
            limit = 29 * 1024 * 1024 if self.path in ('/api/recognize','/api/corners') else 17*1024*1024 if self.path in ('/api/bookmark','/api/bookmark-analysis') else 131072
            if not 0 < size <= limit:
                self.reply(413, {'error': f'JSON body must contain 1 to {limit} bytes'}); return
            self.connection.settimeout(5)
            data = self.rfile.read(size)
            if len(data) != size:
                raise ValueError('Incomplete request body')
            body = strict_json(data.decode('utf-8'))
            if not isinstance(body, dict):
                raise ValueError('Request body must be an object')
            if self.path=='/api/bookmark':
                sys.path.insert(0,str(ROOT/'deployment/bookmark_game_ui'))
                from bookmark_api import handle
                try:result=handle(body)
                except (ValueError,TypeError,KeyError,IndexError,RecursionError) as error:
                    self.reply(400,{'error':str(error)});return
                self.reply(200,result);return
            if self.path=='/api/bookmark-analysis':
                return self.analyse_bookmark(body)
            if self.path in ('/api/recognize','/api/corners'):
                return self.recognize(body,corners_only=self.path=='/api/corners')
            request = snapshot_request(body.get('observation'), 'h5-reviewed-photo')
            include_ownership = body.get('include_ownership', False)
            if type(include_ownership) is not bool:
                raise ValueError('include_ownership must be a boolean')
            if include_ownership:
                request['includeOwnership'] = True
        except (ValueError, UnicodeError, OSError, RecursionError) as error:
            self.reply(400, {'error': str(error)}); return
        if not self.server.slots.acquire(blocking=False):
            self.reply(429, {'error': 'Local analysis queue is full'}); return
        try:
            analysis_started = time.perf_counter()
            result = self.server.engine.query(request, timeout=30)
            analysis_elapsed_ms = (time.perf_counter() - analysis_started) * 1000
            if result['error']:
                self.reply(422, {'error': result['error']})
            else:
                self.reply(200, {'request_id': result['request']['id'],
                                 'analyses': result['responses'], 'warnings': result['warnings'],
                                 'input_mode': 'reviewed-static-setup',
                                 'engine_model': self.server.model_label,
                                 'engine_model_sha256': self.server.model_sha256,
                                 'elapsed_ms': analysis_elapsed_ms,
                                 'input_request': result['request'],
                                 'value_perspective': self.server.value_perspective,
                                 'model_purpose': self.server.model_purpose})
        except TimeoutError as error:
            self.reply(504, {'error': str(error)})
        except (ProtocolError, OSError) as error:
            self.reply(502, {'error': str(error)})
        finally:
            self.server.slots.release()

    def analyse_bookmark(self, body):
        sys.path.insert(0,str(ROOT/'deployment/bookmark_history_ui'))
        from analysis_api import analyse_bookmark, NativeAnalysisError, NativeReplyError
        if not self.server.slots.acquire(blocking=False):
            self.reply(429, {'error':'Local analysis queue is full'});return
        try:
            result=analyse_bookmark(body,self.server.engine,
                model_label=self.server.model_label,model_sha256=self.server.model_sha256,
                value_perspective=self.server.value_perspective,model_purpose=self.server.model_purpose)
            self.reply(200,result)
        except (ValueError,TypeError,KeyError,IndexError,RecursionError) as error:
            self.reply(400,{'error':str(error)})
        except NativeAnalysisError as error:
            self.reply(422,{'error':str(error)})
        except TimeoutError as error:
            self.reply(504,{'error':str(error)})
        except (NativeReplyError,ProtocolError,OSError) as error:
            self.reply(502,{'error':str(error)})
        finally:
            self.server.slots.release()

    def recognize(self, body,corners_only=False):
        try:
            encoded = body.get('image_base64')
            if not isinstance(encoded, str) or not encoded:
                raise ValueError('Encoded photograph is required')
            photo = base64.b64decode(encoded, validate=True)
            if not 0 < len(photo) <= 20 * 1024 * 1024:
                raise ValueError('Photograph must contain 1 byte to 20 MiB')
            variant = body.get('input_variant', 'raw')
            if variant not in ('raw', 'crop', 'warp', 'raw_crop_agree', 'three_view_majority'):
                raise ValueError('input_variant must be raw, crop, warp, raw_crop_agree or three_view_majority')
            check_hands=body.get('check_hands',False)
            if type(check_hands) is not bool:
                raise ValueError('check_hands must be a boolean')
        except (ValueError, binascii.Error) as error:
            self.reply(400, {'error': str(error)}); return
        if not self.server.recognition_slot.acquire(blocking=False):
            self.reply(429, {'error': 'RGB recognition is busy; try again shortly'}); return
        try:
            if self.server.recognizer is None:
                sys.path.insert(0, str(ROOT / 'rgb_round/code'))
                sys.path.insert(0, str(ROOT / 'rgb_round/accelerator'))
                from moku_composite import MokuCompositeRecognizer
                from moku_variants import MokuVariantRecognizer
                from runtime_options import FixedBatchMokuRecognizer
                base = FixedBatchMokuRecognizer(self.server.rgb_backend, self.server.rgb_threads)
                self.server.recognizer = MokuCompositeRecognizer(MokuVariantRecognizer(base))
            if corners_only:
                sys.path.insert(0,str(ROOT/'rgb_round/corners'))
                from propose import propose_encoded
                result=propose_encoded(photo,self.server.recognizer.views.base)
            elif variant == 'raw':
                result = self.server.recognizer.recognize(
                    photo, body.get('board_size'), body.get('corners'))
            else:
                result = self.server.recognizer.recognize(
                    photo, body.get('board_size'), body.get('corners'), variant=variant)
            if check_hands and not corners_only:
                hand_load_ms=0
                if self.server.hand_masker is None:
                    sys.path.insert(0,str(ROOT/'rgb_round/code'))
                    from hand_detection.integration import HandMasker
                    load_started=time.perf_counter()
                    self.server.hand_masker=HandMasker()
                    hand_load_ms=(time.perf_counter()-load_started)*1000
                from hand_check import apply_photo_hand_check
                result=apply_photo_hand_check(photo,result,self.server.hand_masker)
                result['timing_ms']['hand_model_load']=hand_load_ms
                result['timing_ms']['total']+=hand_load_ms
            self.reply(200, result)
        except (ValueError, TypeError) as error:
            self.reply(400, {'error': str(error)})
        except (ImportError, FileNotFoundError) as error:
            self.reply(503, {'error': str(error), 'setup': 'See docs/backend-setup.md and run tools/check_setup.py in the backend Python environment.'})
        except Exception as error:
            self.reply(500, {'error': f'RGB recognition failed: {error}'})
        finally:
            self.server.recognition_slot.release()


def create_server(engine, port=0, model_label='Local input-test model', recognizer=None, rgb_backend='cpu', rgb_threads=2,hand_masker=None, value_perspective='unspecified',model_sha256=None,model_purpose='See the engine model source and search settings.'):
    server = ThreadingHTTPServer(('127.0.0.1', port), Handler)
    server.engine = engine
    server.slots = threading.BoundedSemaphore(2)
    server.recognition_slot = threading.BoundedSemaphore(1)
    server.recognizer = recognizer
    server.hand_masker=hand_masker
    server.rgb_backend = rgb_backend
    server.rgb_threads = rgb_threads
    server.model_label = model_label
    server.value_perspective = value_perspective
    server.model_sha256 = model_sha256
    server.model_purpose = model_purpose
    server.daemon_threads = True
    return server


def main():
    cache = Path.home() / '.cache/go-acquisition/katago-v1.18.2'
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--binary', type=Path, default=cache / 'katago')
    parser.add_argument('--model', type=Path, default=cache / 'test-model.bin.gz')
    parser.add_argument('--config', type=Path, default=ROOT / 'integration_round/trained_engine.cfg')
    parser.add_argument('--port', type=int, default=8765)
    parser.add_argument('--rgb-backend', choices=('cpu', 'coreml', 'cuda'), default='cpu')
    parser.add_argument('--rgb-threads', type=int, choices=(1, 2, 4, 8), default=2)
    args = parser.parse_args()
    settings = re.findall(r'^\s*reportAnalysisWinratesAs\s*=\s*(BLACK|WHITE|SIDETOMOVE)\s*(?:#.*)?$', args.config.read_text(), re.MULTILINE)
    perspective = settings[-1] if settings else 'unspecified'
    with args.model.open('rb') as model_file:
        model_hash = hashlib.file_digest(model_file, 'sha256').hexdigest()
    purpose = 'Small input-test network; this run checks the data connection.' if args.model.name == 'test-model.bin.gz' else 'Use the model identity and visit count when comparing results.'
    with KataGoSession(args.binary.resolve(), args.config.resolve(), args.model.resolve()) as engine:
        server = create_server(engine, args.port, args.model.name, rgb_backend=args.rgb_backend, rgb_threads=args.rgb_threads, value_perspective=perspective,model_sha256=model_hash,model_purpose=purpose)
        print(f'Local recognition and snapshot-analysis API listening at http://127.0.0.1:{server.server_address[1]}', flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            server.server_close()


if __name__ == '__main__': main()
