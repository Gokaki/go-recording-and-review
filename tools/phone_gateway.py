#!/usr/bin/env python3
"""Authenticated LAN adapter for the existing loopback Go/KataGo application.
Default bind is loopback. Use --host 0.0.0.0 explicitly to test from a phone.
Photo analysis uses the existing loopback service. Saved games use the local b18 model.
"""
import argparse,hmac,json,secrets,socket,threading,time
from pathlib import Path
from http.server import ThreadingHTTPServer,BaseHTTPRequestHandler
from urllib.request import Request,urlopen
from urllib.error import HTTPError,URLError
from urllib.parse import urlsplit,unquote
from history_gateway import (
 AnalysisBusy, AnalysisCancelled, DEFAULT_BINARY, DEFAULT_MODEL, EngineRejected,
 HISTORY_BODY_LIMIT, HistoryAnalysis, ProtocolError, RequestConflict,
)
from photo_recognition_gateway import recognize_photo, PHOTO_LIMIT
ASSETS=Path(__file__).resolve().parent.parent/'app/src/main/assets'
LIMIT=512*1024
HISTORY_BODY_TIMEOUT=8

def strict_json(raw):
 def pairs(items):
  d={}
  for k,v in items:
   if k in d:raise ValueError('Duplicate JSON field')
   d[k]=v
  return d
 def invalid(s):raise ValueError('Non-finite JSON number')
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
  return hmac.compare_digest(self.headers.get('Authorization',''),'Bearer '+self.server.token)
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
   if not 0<size<=limit:return self.send(413,{'error':'Analysis body exceeds limit'})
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
    if len(data)>4*1024*1024:raise ValueError('Engine response exceeds limit')
    strict_json(data);self.send(r.status,data)
  except HTTPError as e:
   data=e.read(16384)
   try:strict_json(data)
   except Exception:data=json.dumps({'error':'Engine HTTP '+str(e.code)}).encode()
   self.send(e.code,data)
  except (URLError,TimeoutError,socket.timeout,OSError):self.send(502,{'error':'Local KataGo service is unavailable; start run_demo.py on the computer'})
  except ValueError as e:self.send(502,{'error':str(e)})
  finally:self.server.slots.release()

 def handle_photo(self):
  if self.headers.get_content_type()!='image/jpeg':return self.send(415,{'error':'Use image/jpeg'})
  if not self.server.photo_slot.acquire(False):return self.send(429,{'error':'Automatic recognition is busy'})
  try:
   size=int(self.headers.get('Content-Length','0'))
   if not 12<=size<=PHOTO_LIMIT:return self.send(413,{'error':'Photo exceeds 8 MiB'})
   raw=self.read_history_body(size)
   if len(raw)!=size:raise ValueError('Incomplete original photo')
   result=recognize_photo(self.server.backend,raw,self.headers.get('X-Go-Photo-Id'),self.headers.get('X-Go-Game-Id'),self.headers.get('X-Go-Photo-SHA256'))
   return self.send(200,result)
  except (ValueError,TypeError,UnicodeError,RecursionError) as error:return self.send(422,{'error':str(error)})
  except TimeoutError:return self.send(504,{'error':'Automatic recognition timed out'})
  except (OSError,URLError):return self.send(502,{'error':'Start the automatic recognition service on the computer'})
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
  except OSError:return self.send(502,{'error':'Unable to run local KataGo history analysis'})
  return self.send(200,result)

class GatewayServer(ThreadingHTTPServer):
 def server_close(self):
  try:super().server_close()
  finally:self.history.close()

def create_server(host='127.0.0.1',port=8766,backend='http://127.0.0.1:8765',token=None,*,history=None):
 u=urlsplit(backend)
 if u.scheme!='http' or u.hostname not in {'127.0.0.1','localhost','::1'} or u.path not in {'','/'} or u.query or u.fragment or u.username:
  raise ValueError('Engine backend must be a loopback HTTP base URL')
 token=token or secrets.token_urlsafe(24)
 if not 12<=len(token)<=256 or any(c in token for c in '\r\n'):raise ValueError('Token must be 12–256 characters')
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

if __name__=='__main__':
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--host',default='127.0.0.1');p.add_argument('--port',type=int,default=8766);p.add_argument('--backend',default='http://127.0.0.1:8765');p.add_argument('--token-file',type=Path)
 p.add_argument('--history-binary',type=Path,default=DEFAULT_BINARY)
 p.add_argument('--history-model',type=Path,default=DEFAULT_MODEL)
 a=p.parse_args();token=None
 if a.token_file and a.token_file.exists():token=a.token_file.read_text().strip()
 s=create_server(a.host,a.port,a.backend,token,history=HistoryAnalysis(a.history_binary,a.history_model))
 if a.token_file:
  a.token_file.parent.mkdir(parents=True,exist_ok=True);a.token_file.write_text(s.token);a.token_file.chmod(0o600)
 print(f'Gateway listening on {a.host}:{s.server_port}. Backend: {s.backend}',flush=True)
 print('Token is stored in '+str(a.token_file) if a.token_file else 'Gateway token: '+s.token,flush=True)
 try:s.serve_forever()
 except KeyboardInterrupt:pass
 finally:s.server_close()
