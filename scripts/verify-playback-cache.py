"""Exercise the shared resolver with concurrent/repeated playback requests."""
import sys,time,json,types,concurrent.futures
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import pulse_bridge as b
calls=[]
def extract(*a,**kw):
 calls.append(1);time.sleep(.15)
 return types.SimpleNamespace(returncode=0,stderr=b'',stdout=json.dumps({'title':'Fixture','formats':[{'url':'https://example.com/movie.mp4','protocol':'https','vcodec':'h264','acodec':'aac','ext':'mp4','height':720}]}).encode())
with patch.object(b,'public_url',lambda x:x),patch.object(b,'ensure_extractor',lambda:'extractor'),patch.object(b.subprocess,'run',extract):
 with concurrent.futures.ThreadPoolExecutor(4) as pool:
  results=list(pool.map(b.resolve,['https://example.com/movie']*4))
 results.append(b.resolve('https://example.com/movie'))
 assert len(calls)==1,'Concurrent/repeated playback repeated extraction'
 assert len({x['url'] for x in results})==1,'Stream URLs changed between identical requests'
 b.RESOLVED['https://example.com/movie']=(0,results[0])
 b.resolve('https://example.com/movie')
 assert len(calls)==2,'Expired metadata was not refreshed'
print('Playback cache passed: concurrent collapse, repeat reuse, stable URLs, expiry refresh')
