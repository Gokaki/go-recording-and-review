"""Use target-installed packages; retain the original Mac runtime as a fallback."""
import importlib.util
import platform
import sys
from pathlib import Path
CODE=Path(__file__).resolve().parent
LEGACY=CODE.parents[2]/'board_capture_2026-11-06/camera/.deps'

def mac_fallback_supported():
    return sys.platform=='darwin' and platform.machine()=='arm64' and sys.version_info[:2]==(3,12)

def dependency_directory(name):
    if name=='onnxruntime':return CODE/'.deps'
    if name=='cv2':return LEGACY
    raise ValueError('Unsupported local dependency: '+name)

def prepare_dependency(name):
    """Prefer the active environment. Add matching local Mac binaries when absent."""
    if importlib.util.find_spec(name) is not None:return 'environment'
    if mac_fallback_supported():
        directory=dependency_directory(name)
        if directory.is_dir():
            if str(directory) not in sys.path:sys.path.insert(0,str(directory))
            return str(directory)
    raise ImportError(f'Install {name} for this operating system and Python version with requirements-demo.txt.')
