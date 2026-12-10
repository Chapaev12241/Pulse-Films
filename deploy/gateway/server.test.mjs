import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createGateway} from './server.mjs';
const listen=s=>new Promise(r=>s.listen(0,'127.0.0.1',()=>r('http://127.0.0.1:'+s.address().port)));
test('gateway preserves playback, sessions and CSRF boundary',async()=>{
 let seen;const upstream=http.createServer((req,res)=>{seen={url:req.url,headers:req.headers};if(req.url==='/account.js'){res.end("avatar.startsWith('https://pulse-vibe-music.desyatnichenkoiosyf2.chatgpt.site/api/avatar/')");return;}if(req.url==='/redirect'){res.writeHead(302,{Location:upOrigin+'/next'});return res.end();}res.writeHead(req.headers.range?206:200,{'Set-Cookie':'pulse_session=test; Secure; HttpOnly; SameSite=Lax; Path=/',...(req.headers.range?{'Content-Range':'bytes 0-3/10'}:{})});res.end('film');});
 const upOrigin=await listen(upstream),gateway=createGateway({upstream:upOrigin,musicOrigin:upOrigin,publicOrigin:'https://films.example'}),url=await listen(gateway);
 try{
 let r=await fetch(url+'/api/stream',{headers:{Range:'bytes=0-3',Cookie:'pulse_session=test'}});assert.equal(r.status,206);assert.equal(await r.text(),'film');assert.equal(seen.headers.cookie,'pulse_session=test');assert.match(r.headers.get('set-cookie'),/HttpOnly/);
 r=await fetch(url+'/api/account/login',{method:'POST',headers:{Origin:'https://evil.example'}});assert.equal(r.status,403);
 r=await fetch(url+'/api/account/login',{method:'POST',headers:{Origin:'https://films.example'}});assert.equal(r.status,200);assert.equal(seen.headers.origin,upOrigin);
 r=await fetch(url+'/redirect',{redirect:'manual'});assert.equal(r.headers.get('location'),'https://films.example/next');
 r=await fetch(url+'/account.js');assert.match(await r.text(),/startsWith\('\/pulse-avatar\//);
 await fetch(url+'/pulse-avatar/123',{headers:{Cookie:'secret',Authorization:'secret'}});assert.equal(seen.url,'/api/avatar/123');assert.equal(seen.headers.cookie,undefined);assert.equal(seen.headers.authorization,undefined);
 r=await fetch(url+'//evil.example/hello');assert.equal(r.status,400);
 }finally{gateway.closeAllConnections();upstream.closeAllConnections();await Promise.all([new Promise(r=>gateway.close(r)),new Promise(r=>upstream.close(r))]);}
});
test('relay hop preserves the validated public origin',async()=>{
 let seen;const relay=http.createServer((req,res)=>{seen=req.headers;res.end('ok');});const relayOrigin=await listen(relay),gateway=createGateway({relayOrigin,publicOrigin:'https://films.example'}),url=await listen(gateway);
 try{const r=await fetch(url+'/api/account/login',{method:'POST',headers:{Origin:'https://films.example'}});assert.equal(r.status,200);assert.equal(seen.origin,'https://films.example');assert.equal(seen['bypass-tunnel-reminder'],'Pulse Films');}finally{gateway.closeAllConnections();relay.closeAllConnections();await Promise.all([new Promise(r=>gateway.close(r)),new Promise(r=>relay.close(r))]);}
});
test('relay registration requires its key and accepts only bridge hosts',async()=>{
 const s=createGateway({publicOrigin:'https://films.example',registrationKey:'fixture-secret'}),url=await listen(s);
 try{let r=await fetch(url+'/internal/relay',{method:'POST',body:'{}'});assert.equal(r.status,403);r=await fetch(url+'/internal/relay',{method:'POST',headers:{'x-pulse-relay-key':'fixture-secret'},body:JSON.stringify({origin:'https://evil.example'})});assert.equal(r.status,400);r=await fetch(url+'/internal/relay',{method:'POST',headers:{'x-pulse-relay-key':'fixture-secret'},body:JSON.stringify({origin:'https://test.run.pinggy-free.link'})});assert.equal(r.status,200);}finally{s.closeAllConnections();await new Promise(r=>s.close(r));}
});
