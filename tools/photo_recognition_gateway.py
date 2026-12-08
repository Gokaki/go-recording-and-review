"""Raw private photo to existing automatic-corner and Moku loopback endpoints."""
import base64,hashlib,json,math,time,uuid
from urllib.request import Request,urlopen
from urllib.error import HTTPError

PHOTO_LIMIT=8*1024*1024
REPLY_LIMIT=4*1024*1024
def canonical_uuid(value):
 if not isinstance(value,str) or str(uuid.UUID(value))!=value:raise ValueError('Use a canonical photo/game UUID')
 return value
def recognize_photo(backend,photo,photo_id,game_id,expected_sha,*,timeout=25):
 canonical_uuid(photo_id);canonical_uuid(game_id)
 if not 12<=len(photo)<=PHOTO_LIMIT:raise ValueError('Photo exceeds 8 MiB')
 digest=hashlib.sha256(photo).hexdigest()
 if digest!=expected_sha:raise ValueError('Original photo SHA-256 differs')
 if not photo.startswith(b'\xff\xd8'):raise ValueError('Use a JPEG camera original')
 started=time.monotonic();deadline=started+timeout
 encoded=base64.b64encode(photo).decode('ascii')
 def post(path,body):
  remaining=deadline-time.monotonic()
  if remaining<=0:raise TimeoutError('Automatic recognition timed out')
  request=Request(backend+path,data=json.dumps(body,separators=(',',':')).encode(),headers={'Content-Type':'application/json'},method='POST')
  try:
   with urlopen(request,timeout=remaining) as response:raw=response.read(REPLY_LIMIT+1)
  except HTTPError as error:
   try:message=json.loads(error.read(16384)).get('error','Recognition backend failed')
   except Exception:message='Recognition backend HTTP '+str(error.code)
   raise ValueError(message) from error
  if len(raw)>REPLY_LIMIT:raise ValueError('Recognition reply exceeds limit')
  result=json.loads(raw)
  if not isinstance(result,dict):raise ValueError('Invalid recognition backend reply')
  return result
 proposal=post('/api/corners',{'image_base64':encoded})
 if proposal.get('status')=='unresolved' and proposal.get('corners') is None:
  return {'status':'unresolved','photo_id':photo_id,'game_id':game_id,'sha256':digest,'board_size':19,'states':[-1]*361,'corners':None,'reason':proposal.get('reason','Board corners are not visible'),'corner_source':'automatic-model','elapsed_ms':(time.monotonic()-started)*1000}
 corners=proposal.get('corners')
 if not isinstance(corners,list) or len(corners)!=4 or any(not isinstance(p,list) or len(p)!=2 or any(type(v) not in (float,int) or not math.isfinite(v) for v in p) for p in corners):raise ValueError('Automatic board corners were not found')
 result=post('/api/recognize',{'image_base64':encoded,'board_size':19,'corners':corners,'input_variant':'raw','check_hands':True})
 states=result.get('states')
 if result.get('board_size')!=19 or not isinstance(states,list) or len(states)!=361 or any(type(v) is not int or v not in (-1,0,1,2) for v in states):raise ValueError('Invalid 19-line recognition output')
 return {'status':'recognized','photo_id':photo_id,'game_id':game_id,'sha256':digest,'board_size':19,'states':states,'corners':corners,'corner_source':'automatic-model','recognizer':'Moku-v4','model_sha256':'1cb25057bbc433f4db6838ce28a4dfa9c1ffb2d9b7e0d078aa437eb9ae79dc94','hand_check':result.get('hand_check',result.get('hand_detection')),'elapsed_ms':(time.monotonic()-started)*1000}
