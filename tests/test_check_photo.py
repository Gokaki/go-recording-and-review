import hashlib
from contextlib import redirect_stdout
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import check_photo as checker

try:
    from PIL import Image
except ImportError:
    Image = None

@unittest.skipIf(Image is None, "Pillow is required for real JPEG fixture checks")
class PhotoChecks(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.path = Path(self.directory.name) / "frame.jpg"
        Image.new("RGB", (96, 64), "tan").save(self.path, format="JPEG")

    def test_no_network_or_child_process_is_needed(self):
        with mock.patch("socket.socket", side_effect=AssertionError("network used")), mock.patch("subprocess.Popen", side_effect=AssertionError("process started")):
            self.assertTrue(checker.check_photo(self.path)["file_checks_passed"])

    def test_valid_file_is_unchanged(self):
        before = self.path.read_bytes()
        result = checker.check_photo(self.path)
        self.assertEqual(result["sha256"], hashlib.sha256(before).hexdigest())
        self.assertEqual((result["width"], result["height"]), (96, 64))
        self.assertEqual(self.path.read_bytes(), before)
        self.assertNotIn("path", result)

    def test_jpeg_content_is_used_even_with_other_extension(self):
        other = self.path.with_suffix(".dat")
        other.write_bytes(self.path.read_bytes())
        self.assertTrue(checker.check_photo(other)["file_checks_passed"])

    def test_png_renamed_jpeg_fails(self):
        Image.new("RGB", (96, 64), "tan").save(self.path, format="PNG")
        with self.assertRaisesRegex(checker.PhotoCheckError, "not a JPEG"):
            checker.check_photo(self.path)

    def test_missing_eoi_is_rejected_even_when_verify_accepts(self):
        self.path.write_bytes(self.path.read_bytes()[:-2])
        with Image.open(self.path) as image:
            image.verify()
        with self.assertRaisesRegex(checker.PhotoCheckError, "incomplete"):
            checker.check_photo(self.path)

    def test_tiny_dimension_fails_before_pixels(self):
        Image.new("RGB", (1, 64)).save(self.path, format="JPEG")
        with self.assertRaisesRegex(checker.PhotoCheckError, "dimensions"):
            checker.check_photo(self.path)

    def test_oversize_pixel_header_is_rejected_before_decode(self):
        raw=bytearray(self.path.read_bytes())
        start=raw.index(b"\xff\xc0")
        # Header-only fixture avoids allocating a 36-million-pixel image.
        raw[start+5:start+7]=(6000).to_bytes(2,"big")
        raw[start+7:start+9]=(6000).to_bytes(2,"big")
        self.path.write_bytes(raw)
        with self.assertRaisesRegex(checker.PhotoCheckError, "32,000,000"):
            checker.check_photo(self.path)

    def test_native_dimension_limit_is_checked(self):
        Image.new("RGB", (17000, 2)).save(self.path, format="JPEG")
        with self.assertRaisesRegex(checker.PhotoCheckError, "16,384"):
            checker.check_photo(self.path)

    def test_oversize_file_is_rejected_before_decode(self):
        self.path.write_bytes(b"\xff\xd8"+b"x"*(8*1024*1024)+b"\xff\xd9")
        with self.assertRaisesRegex(checker.PhotoCheckError, "8 MiB"):
            checker.check_photo(self.path)

    def test_orientation_warns_without_edit(self):
        exif = Image.Exif(); exif[274] = 6
        Image.new("RGB", (96,64)).save(self.path, format="JPEG", exif=exif)
        before = self.path.read_bytes()
        result = checker.check_photo(self.path)
        self.assertTrue(result["warnings"])
        self.assertEqual(self.path.read_bytes(), before)

    def test_json_success_and_failure_are_parseable(self):
        for filename, expected in [(str(self.path), 0), (str(self.path)+"-absent", 1)]:
            process = subprocess.run([sys.executable, "-B", str(Path(checker.__file__)), filename, "--json"], capture_output=True, text=True)
            self.assertEqual(process.returncode, expected)
            self.assertEqual(json.loads(process.stdout)["file_checks_passed"], expected == 0)
            self.assertEqual(process.stderr, "")

class WithoutPillow(unittest.TestCase):
    def test_inaccessible_parent_keeps_the_json_error_contract(self):
        with mock.patch.object(Path, "is_file", side_effect=PermissionError("private location")), redirect_stdout(io.StringIO()) as output:
            self.assertEqual(checker.main(["fixture.jpg", "--json"]), 1)
        result=json.loads(output.getvalue())
        self.assertFalse(result["file_checks_passed"])
        self.assertIn("read permission", result["error"])
        self.assertNotIn("private location", result["error"])

    def test_help_does_not_import_pillow(self):
        with redirect_stdout(io.StringIO()), mock.patch.dict(sys.modules, {"PIL": None}):
            with self.assertRaises(SystemExit) as caught:
                checker.main(["--help"])
        self.assertEqual(caught.exception.code, 0)

    def test_directory_is_rejected(self):
        with tempfile.TemporaryDirectory() as folder:
            with self.assertRaisesRegex(checker.PhotoCheckError, "existing local JPEG"):
                checker.check_photo(folder)

    def test_missing_pillow_has_actionable_error(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "fixture.jpg"
            path.write_bytes(b"\xff\xd8" + b"x"*20 + b"\xff\xd9")
            with mock.patch.dict(sys.modules, {"PIL": None}):
                with self.assertRaisesRegex(checker.PhotoCheckError, "Install Pillow"):
                    checker.check_photo(path)

if __name__ == "__main__":
    unittest.main()
