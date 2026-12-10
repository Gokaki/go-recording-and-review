# Check a saved camera frame

Use this when a camera integration trial has produced a local JPEG and the app reports a file or decode error. Keep the original for comparison.

From the repository root, use the backend environment:

```sh
.venv/bin/python tools/check_photo.py path/to/frame.jpg
```

The command reads one local file, decodes its pixels and prints its dimensions and compressed size. It checks the mobile limit of 8 MiB, dimensions from 2 to 16,384 on each side, and the recognizer limit of 32,000,000 pixels. The file stays unchanged, and the command runs offline with Pillow.

Add `--json` for script-readable output, including the original SHA-256. Exit status 0 means file checks passed; 1 indicates a file or decoding prerequisite to fix; 2 indicates an argument error. JSON output omits the source path and private EXIF fields.

For an EXIF rotation or mirror warning, compare the displayed image, native saved dimensions and returned corners during the integration trial. All must use the same orientation. Configure the camera to return upright pixels with EXIF orientation absent or set to 1 to keep the saved dimensions and recognition coordinates consistent. A renamed PNG, an HTML page or a truncated response needs to be replaced by a complete JPEG snapshot from the configured camera.

After checking the file, inspect the whole physical 19-line board, including every outer intersection. Check that stones are distinguishable and that focus, glare, hands and perspective leave the grid visible. Test a complete board view before recording: partial-board close-ups can still confuse the automatic recognizer.

To confirm a new move, the recorder requires distinct image fingerprints. An unchanged board can represent either waiting or a pass, and the current recording screen has no pass control. See [camera integration](camera-interface.md) for frame freshness and [troubleshooting](troubleshooting.md) for interrupted recordings.
