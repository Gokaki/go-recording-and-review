"""Exercise real HTTP gateway validation against a bounded local fake backend."""
import json,sys,threading,unittest
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.request import Request,urlopen
from urllib.error import HTTPError
sys.path.insert(0,str(Path(__file__).resolve().parent.parent/'tools'))
import phone_gateway as gateway
TOKEN='unit-test-token-1234'
class Backend(BaseHTTPRequestHandler):
 calls=[]
 def log_message(self,*args):pass
 def do_POST(self):
  Backend.calls.append((self.path,json.loads(self.rfile.read(int(self.headers['Content-Length'])))))
  data=b'{"test_fixture":true,"analyses":[]}'
  self.send_response(200);self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
class GatewayTest(unittest.TestCase):
 @classmethod
 def setUpClass(cls):
  cls.backend=ThreadingHTTPServer(('127.0.0.1',0),Backend)
  cls.server=gateway.create_server(port=0,backend=f'http://127.0.0.1:{cls.backend.server_port}',token=TOKEN)
  for s in [cls.backend,cls.server]:threading.Thread(target=s.serve_forever,daemon=True).start()
  cls.base=f'http://127.0.0.1:{cls.server.server_port}'
 @classmethod
 def tearDownClass(cls):
  for s in [cls.server,cls.backend]:s.shutdown();s.server_close()
 def request(self,path='/analyse',body=None,token=TOKEN,origin=None):
  headers={'Content-Type':'application/json','Authorization':'Bearer '+token}
  if origin:headers['Origin']=origin
  data=json.dumps(body or {'observation':{'reviewed':True}}).encode()
  try:
   with urlopen(Request(self.base+path,data,headers),timeout=3) as r:return r.status,json.load(r)
  except HTTPError as e:
   with e:return e.code,json.load(e)
 def test_requires_token(self):self.assertEqual(self.request(token='wrong')[0],401)
 def test_requires_review(self):self.assertEqual(self.request(body={'observation':{'reviewed':False}})[0],400)
 def test_rejects_foreign_origin(self):self.assertEqual(self.request(origin='http://untrusted.example')[0],403)
 def test_forwards_only_expected_route(self):
  before=len(Backend.calls);status,body=self.request();self.assertEqual(status,200);self.assertTrue(body['test_fixture']);self.assertEqual(len(Backend.calls),before+1);self.assertEqual(Backend.calls[-1][0],'/api/analyse')
 def test_unknown_route(self):self.assertEqual(self.request('/api/anything')[0],404)
 def test_rejects_nonlocal_backend(self):
  with self.assertRaises(ValueError):gateway.create_server(backend='http://example.com')
 def test_asset_paths(self):
  with urlopen(self.base+'/assets/ui/index.html') as r:
   self.assertEqual(r.headers.get_content_type(),'text/html')
   self.assertIn(b'<!doctype html>',r.read().lower())
  with self.assertRaises(HTTPError) as caught:urlopen(self.base+'/assets/%2e%2e/AndroidManifest.xml')
  with caught.exception as e:self.assertEqual(e.code,404)
 def test_duplicate_json(self):
  with self.assertRaises(ValueError):gateway.strict_json('{"a":1,"a":2}')
if __name__=='__main__':unittest.main(verbosity=2)
