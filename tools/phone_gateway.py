#!/usr/bin/env python3
"""Connect the phone app to recognition and KataGo analysis on your computer.

The gateway listens on loopback by default. Use --host 0.0.0.0 to connect a
phone on your LAN. Photo requests go to the local backend; saved games use
the configured b18 model. Analysis and recognition requests require a token.
"""
import argparse,hmac,json,secrets,socket,threading,time
from pathlib import Path
from http.server import ThreadingHTTPServer,BaseHTTPRequestHandler
from urllib.request import Request,urlopen
from urllib.error import HTTPError,URLError
from urllib.parse import urlsplit,unquote
from history_gateway import (
 AnalysisBusy, AnalysisCancelled, DEFAULT_BINARY, DEFAULT_MODEL, EngineRejected,
 DEFAULT_SEARCH_THREADS, MAX_SEARCH_THREADS, HISTORY_BODY_LIMIT, HistoryAnalysis, ProtocolError,
 RequestConflict, validate_search_threads,
)
from photo_recognition_gateway import recognize_photo, PHOTO_LIMIT
ASSETS=Path(__file__).resolve().parent.parent/'app/src/main/assets'
LIMIT=512*1024
HISTORY_BODY_TIMEOUT=8

def strict_json(raw):
 def pairs(items):
  d={}
  for k,v in items:
   if k in d:raise ValueError('JSON field names must be unique')
   d[k]=v
  return d
 def invalid(s):raise ValueError('Use finite numbers in JSON')
 return json.loads(raw,object_pairs_hook=pairs,parse_constant=invalid)

class Handler(BaseHTTPRequestHandler):
 server_version='GoRecordGateway/0.1'
 def log_message(self,fmt,*args):pass
 def send(self,status,data,content_type='application/json'):
  if not isinstance(data,bytes):data=json.dumps(data,ensure_ascii=False,allow_nan=False).encode()
  self.send_response(status);self.send_header('Content-Type',content_type);self.send_header('Content-Length',str(len(data)))
  self.send_header('Cache-Control','no-store');self.send_header('X-Content-Type-Options','nosniff')
  try:
   self.end_headers()
   self.wfile.write(data)
  except (BrokenPipeError, ConnectionResetError, TimeoutError):
   self.close_connection=True
 def auth(self):
  authorization=self.headers.get('Authorization','')
  return authorization.isascii() and hmac.compare_digest(authorization,'Bearer '+self.server.token)
 def read_history_body(self,size):
  deadline=time.monotonic()+HISTORY_BODY_TIMEOUT
  data=bytearray()
  while len(data)<size:
   remaining=deadline-time.monotonic()
   if remaining<=0:raise TimeoutError('Request body timed out')
   self.connection.settimeout(remaining)
   chunk=self.rfile.read1(min(64*1024,size-len(data)))
   if not chunk:break
   data.extend(chunk)
  self.connection.settimeout(HISTORY_BODY_TIMEOUT)
  return data
 def do_GET(self):
  path=urlsplit(self.path).path
  if path=='/health':return self.send(200,{'service':'Go Record gateway','version':'0.1.0','engine_url':self.server.backend,'authenticated_analysis':True})
  if path=='/':self.send_response(302);self.send_header('Location','/assets/ui/index.html');self.end_headers();return
  if path.startswith('/assets/'):
   file=(ASSETS/unquote(path[len('/assets/'):])).resolve()
   if not file.is_relative_to(ASSETS.resolve()) or not file.is_file():return self.send(404,{'error':'Asset not found'})
   types={'.mjs':'application/javascript','.js':'application/javascript','.css':'text/css','.html':'text/html','.json':'application/json'}
   return self.send(200,file.read_bytes(),types.get(file.suffix,'application/octet-stream'))
  return self.send(404,{'error':'Unknown endpoint'})
 def do_POST(self):
  path=urlsplit(self.path).path
  if path not in {'/analyse','/analyse-history','/analyse-history/cancel','/recognize-photo'}:return self.send(404,{'error':'Unknown endpoint'})
  if not self.auth():return self.send(401,{'error':'Enter the gateway token shown on your computer'})
  origin=self.headers.get('Origin')
  host=self.headers.get('Host','')
  if origin and origin not in {'http://'+host,'https://'+host}:return self.send(403,{'error':'Unexpected browser origin'})
  if path=='/recognize-photo':return self.handle_photo()
  if self.headers.get_content_type()!='application/json':return self.send(415,{'error':'Use application/json'})
  try:
   size=int(self.headers.get('Content-Length','0'))
   limit={'/analyse':LIMIT,'/analyse-history':HISTORY_BODY_LIMIT,'/analyse-history/cancel':1024}[path]
   if not 0<size<=limit:return self.send(413,{'error':f'Send an analysis request from 1 through {limit} bytes'})
   if path=='/analyse':
    self.connection.settimeout(8);raw=self.rfile.read(size)
   else:
    raw=self.read_history_body(size)
   if len(raw)!=size:raise ValueError('Incomplete request')
   body=strict_json(raw)
   if path!='/analyse':
    return self.handle_history(path,body)
   if not isinstance(body,dict) or not isinstance(body.get('observation'),dict):raise ValueError('Supply a reviewed observation')
   if body['observation'].get('reviewed') is not True:raise ValueError('Review every point before analysis')
  except (ValueError,UnicodeError,TypeError,RecursionError) as e:return self.send(400,{'error':str(e)})
  except TimeoutError:return self.send(408,{'error':'Request body timed out'})
  if not self.server.slots.acquire(False):return self.send(429,{'error':'Analysis is busy; try again after the current request'})
  try:
   request=Request(self.server.backend+'/api/analyse',data=raw,headers={'Content-Type':'application/json'},method='POST')
   with urlopen(request,timeout=40) as r:
    data=r.read(4*1024*1024+1)
    if len(data)>4*1024*1024:raise ValueError('Engine response exceeds 4 MiB')
    strict_json(data);self.send(r.status,data)
  except HTTPError as e:
   data=e.read(16384)
   try:strict_json(data)
   except Exception:data=json.dumps({'error':'Engine HTTP '+str(e.code)}).encode()
   self.send(e.code,data)
  except (URLError,TimeoutError,socket.timeout,OSError):self.send(502,{'error':'Local backend is unavailable. Start backend/acquisition/integration_round/local_server.py with the trained-model command in docs/backend-setup.md'})
  except ValueError as e:self.send(502,{'error':str(e)})
  finally:self.server.slots.release()

 def handle_photo(self):
  if self.headers.get_content_type()!='image/jpeg':return self.send(415,{'error':'Use image/jpeg'})
  if not self.server.photo_slot.acquire(False):return self.send(429,{'error':'Automatic recognition is busy'})
  try:
   size=int(self.headers.get('Content-Length','0'))
   if not 12<=size<=PHOTO_LIMIT:return self.send(413,{'error':'Use a JPEG between 12 bytes and 8 MiB'})
   raw=self.read_history_body(size)
   if len(raw)!=size:raise ValueError('Incomplete original photo')
   result=recognize_photo(self.server.backend,raw,self.headers.get('X-Go-Photo-Id'),self.headers.get('X-Go-Game-Id'),self.headers.get('X-Go-Photo-SHA256'))
   return self.send(200,result)
  except (ValueError,TypeError,UnicodeError,RecursionError) as error:return self.send(422,{'error':str(error)})
  except TimeoutError:return self.send(504,{'error':'Automatic recognition timed out'})
  except (OSError,URLError):return self.send(502,{'error':'Recognition backend is unavailable. Start the local_server.py command in docs/backend-setup.md on the computer'})
  finally:self.server.photo_slot.release()

 def handle_history(self,path,body):
  history=self.server.history
  if path=='/analyse-history/cancel':
   try:status,result=history.cancel(body)
   except AnalysisBusy as e:return self.send(429,{'error':str(e)})
   return self.send(status,result)
  try:
   result=history.analyse(body)
  except AnalysisCancelled as e:
   return self.send(409,{'error':str(e),'code':'analysis-cancelled','query_id':body['query_id']})
  except RequestConflict as e:return self.send(409,{'error':str(e)})
  except AnalysisBusy as e:return self.send(429,{'error':str(e)})
  except EngineRejected as e:return self.send(422,{'error':str(e)})
  except TimeoutError as e:return self.send(504,{'error':str(e),'code':'analysis-timed-out'})
  except ProtocolError as e:return self.send(502,{'error':str(e)})
  except OSError:return self.send(502,{'error':'Cannot run KataGo history analysis. Check --history-binary and --history-model using docs/backend-setup.md'})
  return self.send(200,result)

class GatewayServer(ThreadingHTTPServer):
 def server_close(self):
  try:super().server_close()
  finally:self.history.close()

def create_server(host='127.0.0.1',port=8766,backend='http://127.0.0.1:8765',token=None,*,history=None):
 try:
  u=urlsplit(backend)
  valid_backend=(u.scheme=='http' and u.hostname in {'127.0.0.1','localhost','::1'}
                 and u.path in {'','/'} and not u.query and not u.fragment
                 and u.username is None and (u.port is None or 1<=u.port<=65535))
 except ValueError:
  valid_backend=False
 if not valid_backend:
  raise ValueError('Set --backend to a loopback HTTP base URL, such as http://127.0.0.1:8765')
 if type(port) is not int or not 0<=port<=65535:
  raise ValueError('Set --port to an integer from 0 through 65535')
 token=secrets.token_urlsafe(24) if token is None else token
 if not isinstance(token,str) or not 12<=len(token)<=256 or any(not 33<=ord(c)<=126 for c in token):
  raise ValueError('Use a gateway token with 12–256 printable ASCII characters and no spaces')
 server=GatewayServer((host,port),Handler,bind_and_activate=False)
 server.backend=backend.rstrip('/')
 server.token=token
 server.slots=threading.BoundedSemaphore(2)
 server.photo_slot=threading.BoundedSemaphore(1)
 server.history=HistoryAnalysis() if history is None else history
 try:
  server.server_bind()
  server.server_activate()
 except OSError:
  server.server_close()
  raise
 return server

def search_thread_argument(value):
 try:return validate_search_threads(int(value))
 except ValueError as error:
  raise argparse.ArgumentTypeError(f'search_threads must be an integer from 1 through {MAX_SEARCH_THREADS}') from error

def main(argv=None):
 p=argparse.ArgumentParser(description=__doc__,epilog='For desktop dependencies and startup commands, see docs/backend-setup.md.')
 p.add_argument('--host',default='127.0.0.1',help='Gateway bind address (default: %(default)s). Use 0.0.0.0 for a phone on your LAN.')
 p.add_argument('--port',type=int,default=8766,help='Gateway port, 1 through 65535; 0 selects a free port (default: %(default)s)')
 p.add_argument('--backend',default='http://127.0.0.1:8765',help='Local backend base URL on loopback (default: %(default)s)')
 p.add_argument('--token-file',type=Path,help='Read or create an owner-only file containing a 12–256 character ASCII token without spaces')
 p.add_argument('--history-binary',type=Path,default=DEFAULT_BINARY,help='KataGo executable for saved-game analysis (default: %(default)s)')
 p.add_argument('--history-model',type=Path,default=DEFAULT_MODEL,help='Pinned b18 model for saved-game analysis; the gateway verifies its SHA-256 (default: %(default)s)')
 p.add_argument('--history-search-threads',type=search_thread_argument,default=DEFAULT_SEARCH_THREADS,metavar='N',help='Maximum search threads per position, 1 through 4 (default: %(default)s). Each request keeps its limit of 32 visits.')
 a=p.parse_args(argv);token=None
 try:
  if a.token_file and a.token_file.exists():token=a.token_file.read_text(encoding='utf-8').strip()
 except (OSError,UnicodeError):
  p.error('Cannot read --token-file. Choose a readable UTF-8 text file containing the gateway token.')
 try:
  s=create_server(a.host,a.port,a.backend,token,history=HistoryAnalysis(a.history_binary,a.history_model,search_threads=a.history_search_threads))
 except ValueError as error:
  p.error(str(error))
 except OSError:
  p.error('Cannot bind the gateway. Check --host and choose an available --port.')
 try:
  if a.token_file:
   a.token_file.parent.mkdir(parents=True,exist_ok=True);a.token_file.write_text(s.token,encoding='utf-8');a.token_file.chmod(0o600)
 except OSError:
  s.server_close()
  p.error('Cannot save --token-file. Choose a writable file with owner-only permissions.')
 print(f'Gateway listening on {a.host}:{s.server_port}. Backend: {s.backend}',flush=True)
 print(f'History search thread limit: {a.history_search_threads}. Visit limit: 32.',flush=True)
 print('Token is stored in '+str(a.token_file) if a.token_file else 'Gateway token: '+s.token,flush=True)
 try:s.serve_forever()
 except KeyboardInterrupt:pass
 finally:s.server_close()

if __name__=='__main__':
 main()
