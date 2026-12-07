import assert from 'node:assert/strict';
import {api} from '../worker/api.mjs';
const env={STREAM_SECRET:'cache-test-secret',BRIDGE_ORIGIN:'https://bridge.example.com',BRIDGE_TOKEN:'test-token'};
const original=globalThis.fetch;let requests=0;
globalThis.fetch=async (url,options)=>{
 if(String(url).endsWith('/api/resolve'))return Response.json({url:'/api/stream?t=fixture',kind:'hls',provider:'fixture'});
 assert.equal(options.headers.Authorization,'Bearer test-token');requests++;
 return new Response('#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXTINF:6,\n/api/stream?t=segment\n#EXT-X-ENDLIST',{headers:{'Content-Type':'application/vnd.apple.mpegurl'}});
};
try{
 const r=await api(new Request('https://site.example.com/api/resolve',{method:'POST',body:JSON.stringify({url:'https://example.com/movie'})}),env);const info=await r.json();
 const first=await api(new Request(new URL(info.url,'https://site.example.com')),env);const body=await first.text();
 const again=await api(new Request(new URL(info.url,'https://site.example.com')),env);
 assert.equal(await again.text(),body);assert.equal(requests,1,'Repeated playlist fetched across tunnel again');
 const tampered=await api(new Request(new URL(info.url+'x','https://site.example.com')),env);assert.equal(tampered.status,422,'Cached playlist skipped signature validation');
 console.log('Playlist cache passed: repeat reuse, stable signed segments, authorization validation');
}finally{globalThis.fetch=original;}
