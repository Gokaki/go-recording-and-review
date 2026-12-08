"""Inspect a saved camera JPEG locally and leave the original unchanged."""
import argparse
import hashlib
import io
import json
from pathlib import Path
import sys

MAX_BYTES = 8 * 1024 * 1024
MAX_PIXELS = 32_000_000
MAX_DIMENSION = 16384

class PhotoCheckError(ValueError):
    pass

def check_photo(path):
    path = Path(path)
    try:
        if not path.is_file():
            raise PhotoCheckError("Choose an existing local JPEG file.")
        with path.open("rb") as source:
            data = source.read(MAX_BYTES + 1)
    except OSError as error:
        raise PhotoCheckError("The file cannot be read. Check its read permission.") from error
    if not 12 <= len(data) <= MAX_BYTES:
        raise PhotoCheckError("Use one complete JPEG between 12 bytes and 8 MiB.")
    if not data.startswith(b"\xff\xd8"):
        raise PhotoCheckError("This is not a JPEG. Use a snapshot image, not HTML, PNG or an MJPEG response.")
    if not data.endswith(b"\xff\xd9"):
        raise PhotoCheckError("JPEG is incomplete. Retain the original and check that the camera completed its response.")
    try:
        from PIL import Image, ImageFile
    except ImportError as error:
        raise PhotoCheckError("Install Pillow in the Python environment running this command: python -m pip install -r requirements-backend.txt") from error
    if ImageFile.LOAD_TRUNCATED_IMAGES:
        raise PhotoCheckError("Strict JPEG decoding is disabled in this process. Run the command in a fresh Python process.")
    try:
        with Image.open(io.BytesIO(data), formats=["JPEG"]) as image:
            width, height = image.size
            if min(width, height) < 2 or max(width, height) > MAX_DIMENSION or width * height > MAX_PIXELS:
                raise PhotoCheckError("Use dimensions from 2 to 16,384 on each side and no more than 32,000,000 pixels.")
            orientation = image.getexif().get(274, 1)
            mode = image.mode
            image.load()
    except PhotoCheckError:
        raise
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError) as error:
        raise PhotoCheckError("JPEG decoding failed. Retain the original and check that the camera completed its response.") from error
    warnings = []
    if orientation != 1:
        warnings.append("EXIF orientation is not upright. Compare recognition corners with the correctly oriented image and confirm the saved dimensions. The original stays unchanged.")
    return {
        "file_checks_passed": True,
        "bytes": len(data),
        "width": width,
        "height": height,
        "mode": mode,
        "sha256": hashlib.sha256(data).hexdigest(),
        "warnings": warnings,
        "next_step": "Next, check framing, focus, glare and hands on the whole physical 19-line board, then test recognition with that view.",
    }

def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("image", type=Path, help="local JPEG to inspect without editing it")
    parser.add_argument("--json", action="store_true", help="emit a JSON result")
    args = parser.parse_args(argv)
    try:
        result = check_photo(args.image)
    except PhotoCheckError as error:
        if args.json:
            print(json.dumps({"file_checks_passed": False, "error": str(error)}))
        else:
            print(str(error), file=sys.stderr)
        return 1
    if args.json:
        print(json.dumps(result))
    else:
        print(f"JPEG decoded: {result['width']} x {result['height']} pixels, {result['bytes']} bytes.")
        for warning in result["warnings"]:
            print("Warning: " + warning)
        print(result["next_step"])
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
