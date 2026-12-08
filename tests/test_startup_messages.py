"""Exercise setup advice over local HTTP without loading models."""
import base64
import importlib.util
import json
from pathlib import Path
import sys
import threading
import unittest
from unittest import mock
from urllib.error import HTTPError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
ACQUISITION = ROOT / "backend/acquisition"
sys.path.insert(0, str(ACQUISITION / "integration_round"))
sys.path.insert(0, str(ACQUISITION / "rgb_round/code"))
import local_server
import runtime_dependencies

class MissingRecognizer:
    def recognize(self, *args):
        raise ImportError("Recognition dependency is missing")

class SetupAdvice(unittest.TestCase):
    def test_recognition_setup_error_points_to_existing_instructions(self):
        server = local_server.create_server(object(), recognizer=MissingRecognizer())
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            body = json.dumps({"image_base64": base64.b64encode(b"controlled fixture").decode(), "board_size":19,"corners":[[0,0],[1,0],[1,1],[0,1]]}).encode()
            request = Request(f"http://127.0.0.1:{server.server_port}/api/recognize", body, {"Content-Type":"application/json"})
            with self.assertRaises(HTTPError) as caught:
                urlopen(request, timeout=3)
            with caught.exception as error:
                self.assertEqual(error.code,503)
                result=json.load(error)
            self.assertIn("docs/backend-setup.md",result["setup"])
            self.assertTrue((ROOT/"docs/backend-setup.md").is_file())
            self.assertIn("tools/check_setup.py",result["setup"])
        finally:
            server.shutdown();server.server_close();thread.join(timeout=2)

    def test_missing_runtime_names_the_actual_requirements_file(self):
        with mock.patch.object(runtime_dependencies.importlib.util,"find_spec",return_value=None), mock.patch.object(runtime_dependencies,"mac_fallback_supported",return_value=False):
            with self.assertRaises(ImportError) as caught:
                runtime_dependencies.prepare_dependency("onnxruntime")
        self.assertIn("requirements-backend.txt",str(caught.exception))
        self.assertTrue((ROOT/"requirements-backend.txt").is_file())

if __name__ == "__main__":
    unittest.main()
