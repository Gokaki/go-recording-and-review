"""Fixed-batch runtime for the unchanged manual-grid Moku adapter. MIT."""
from pathlib import Path
import hashlib,sys,time
C=Path(__file__).resolve().parents[1]/'code'
for directory in (C,):
 if str(directory) not in sys.path:sys.path.insert(0,str(directory))
from moku_recognizer import MokuRecognizer,MODEL_PATH,MODEL_SHA256
from runtime_dependencies import prepare_dependency

class FixedBatchMokuRecognizer(MokuRecognizer):
 def __init__(self,backend='cpu',intra_op_threads=2,*,cuda_device_id=0,cuda_mem_limit_mib=1024,profile_prefix=None):
  prepare_dependency('onnxruntime')
  import onnxruntime as ort
  if backend not in ('cpu','coreml','cuda'):raise ValueError('backend must be cpu, coreml or cuda')
  if type(intra_op_threads) is not int or not 1<=intra_op_threads<=16:raise ValueError('CPU thread count must be1…16')
  if type(cuda_device_id) is not int or cuda_device_id<0:raise ValueError('CUDA device ID must be a non-negative integer')
  if type(cuda_mem_limit_mib) is not int or not 64<=cuda_mem_limit_mib<=65536:raise ValueError('CUDA arena limit must be64…65536MiB')
  started=time.perf_counter()
  if hashlib.sha256(MODEL_PATH.read_bytes()).hexdigest()!=MODEL_SHA256:raise ValueError('Moku model SHA256 mismatch')
  options=ort.SessionOptions();options.intra_op_num_threads=intra_op_threads;options.inter_op_num_threads=1
  options.add_free_dimension_override_by_name('batch_size',1)
  if profile_prefix is not None:
   options.enable_profiling=True;options.profile_file_prefix=str(profile_prefix)
  providers=['CPUExecutionProvider']
  requested_provider='CPUExecutionProvider'
  if backend=='coreml':
   if 'CoreMLExecutionProvider' not in ort.get_available_providers():raise RuntimeError('CoreML execution provider is unavailable in this runtime')
   cache=Path.home()/'.cache/go-acquisition/coreml-moku-static';cache.mkdir(exist_ok=True,parents=True)
   providers=[('CoreMLExecutionProvider',{'ModelFormat':'MLProgram','MLComputeUnits':'ALL','RequireStaticInputShapes':'1','EnableOnSubgraphs':'0','ModelCacheDirectory':str(cache)}),'CPUExecutionProvider']
   requested_provider='CoreMLExecutionProvider'
  if backend=='cuda':
   if 'CUDAExecutionProvider' not in ort.get_available_providers():raise RuntimeError('CUDA execution provider is unavailable. Install an ONNX Runtime GPU build matching the target GPU, CUDA and cuDNN versions.')
   providers=[('CUDAExecutionProvider',{'device_id':str(cuda_device_id),'gpu_mem_limit':str(cuda_mem_limit_mib*1024*1024),'cudnn_conv_algo_search':'HEURISTIC','cudnn_conv_use_max_workspace':'0','do_copy_in_default_stream':'1','use_tf32':'0'}),'CPUExecutionProvider']
   requested_provider='CUDAExecutionProvider'
  self.session=ort.InferenceSession(str(MODEL_PATH),sess_options=options,providers=providers)
  if requested_provider not in self.session.get_providers():raise RuntimeError(f'{requested_provider} was requested but the session loaded {self.session.get_providers()}. Check the target runtime libraries and GPU architecture.')
  if backend!='cpu':self.session.disable_fallback()
  self.cuda_device_id=cuda_device_id;self.cuda_mem_limit_mib=cuda_mem_limit_mib;self.profile_prefix=str(profile_prefix) if profile_prefix is not None else None
  self.model_path=str(MODEL_PATH);self.model_sha256=MODEL_SHA256;self.runtime_version=ort.__version__;self.threads=intra_op_threads;self.backend=backend;self.initialization_ms=(time.perf_counter()-started)*1000
 def recognize(self,image_bytes,board_size,corners):
  result=super().recognize(image_bytes,board_size,corners)
  result['provenance']['runtime_configuration']={'fixed_batch_size':1,'requested_backend':self.backend,'intra_op_threads':self.threads,'coreml_static_shapes':self.backend=='coreml','session_providers':self.session.get_providers()}
  if self.backend=='cuda':result['provenance']['runtime_configuration'].update(cuda_device_id=self.cuda_device_id,cuda_arena_limit_bytes=self.cuda_mem_limit_mib*1024*1024,cudnn_conv_algo_search='HEURISTIC',cudnn_conv_use_max_workspace=False,use_tf32=False)
  return result
