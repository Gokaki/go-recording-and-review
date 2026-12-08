"""Check Android startup messages without compiling or generating a key."""
import os
from contextlib import redirect_stderr
import io
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

SCRIPT = Path(__file__).resolve().parents[1] / "tools/build_android.py"

class BuildStartup(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name)
        self.output = self.root / "output"
        self.environment = {**os.environ, "GO_ANDROID_BUILD_TOOLS": str(self.root / "sdk"), "GO_ANDROID_JAR": str(self.root / "android.jar"), "GO_JAVA_BIN": str(self.root / "jdk"), "GO_ANDROID_OUTPUT": str(self.output)}

    def invoke(self, *args):
        return subprocess.run([sys.executable, "-B", str(SCRIPT), *args], env=self.environment, text=True, capture_output=True, timeout=5)

    def test_help_creates_no_output(self):
        result = self.invoke("--help")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("GO_ANDROID_BUILD_TOOLS", result.stdout)
        self.assertFalse(self.output.exists())

    def test_inaccessible_tool_directory_reports_the_setting(self):
        with mock.patch.dict(os.environ,self.environment), mock.patch.object(sys,"argv",[str(SCRIPT)]), mock.patch.object(Path,"is_file",side_effect=PermissionError("private location")), redirect_stderr(io.StringIO()) as output:
            with self.assertRaises(SystemExit) as caught:
                runpy.run_path(str(SCRIPT),run_name="__main__")
        self.assertEqual(caught.exception.code,2)
        self.assertIn("GO_ANDROID_BUILD_TOOLS",output.getvalue())
        self.assertNotIn("private location",output.getvalue())
        self.assertFalse(self.output.exists())

    def test_missing_tools_are_actionable_and_create_no_output(self):
        result = self.invoke()
        self.assertEqual(result.returncode, 2)
        self.assertIn("GO_ANDROID_JAR", result.stderr)
        self.assertIn("GO_JAVA_BIN", result.stderr)
        self.assertNotIn("Traceback", result.stderr)
        self.assertFalse(self.output.exists())

    def test_unknown_option_is_rejected_before_output(self):
        result = self.invoke("--unexpected")
        self.assertEqual(result.returncode, 2)
        self.assertFalse(self.output.exists())

    def test_existing_output_is_preserved_before_tool_execution(self):
        for relative in ("sdk/aapt2", "sdk/zipalign", "sdk/lib/d8.jar", "sdk/lib/apksigner.jar", "android.jar", "jdk/java", "jdk/javac", "jdk/keytool"):
            path=self.root/relative
            path.parent.mkdir(parents=True,exist_ok=True)
            path.write_text("#!/bin/sh\nexit 99\n")
            path.chmod(0o700)
        self.output.mkdir()
        marker=self.output/"saved.txt"; marker.write_text("retained")
        result=self.invoke()
        self.assertEqual(result.returncode, 2)
        self.assertIn("GO_ANDROID_OUTPUT",result.stderr)
        self.assertEqual(marker.read_text(),"retained")
        self.assertEqual(list(self.output.iterdir()),[marker])

if __name__ == "__main__":
    unittest.main()
