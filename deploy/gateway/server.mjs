import http from 'node:http';
import https from 'node:https';
import {existsSync,readFileSync} from 'node:fs';
import {extname} from 'node:path';
import {createHash,timingSafeEqual} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const builtIn={};
const SITE='https://pulse-films-mb-20261207.desyatnichenkoiosyf2.chatgpt.site';
const MUSIC='https://pulse-vibe-music.desyatnichenkoiosyf2.chatgpt.site';
const hop=new Set(['connection','keep-alive','proxy-authenticate','proxy-authorization','te','trailer','transfer-encoding','upgrade']);
export function createGateway({upstream=SITE,publicOrigin,musicOrigin=MUSIC,relayOrigin,registrationKey,registrationDigest,staticRoot}={}) {
 const origin=new URL(publicOrigin).origin, music=new URL(musicOrigin);let base=new URL(relayOrigin||upstream);
 return http.createServer((req,res)=>{
  if(!req.url.startsWith('/')||req.url.startsWith('//')){res.writeHead(400);return res.end();}
  const path=new URL(req.url,'http://gateway.invalid');
  if(path.pathname==='/internal/relay'){
   const supplied=Buffer.from(String(req.headers['x-pulse-relay-key']||'')),expected=registrationKey?createHash('sha256').update(registrationKey).digest():Buffer.from(registrationDigest||'','hex');
   if(req.method!=='POST'||!expected.length|| !supplied.length||!timingSafeEqual(createHash('sha256').update(supplied).digest(),expected)){res.writeHead(403);return res.end();}
   let body='';req.on('data',c=>{body+=c;if(body.length>1000)req.destroy();});req.on('end',()=>{try{const next=new URL(JSON.parse(body).origin);if(next.protocol!=='https:'||!next.hostname.endsWith('.run.pinggy-free.link')||next.pathname!=='/'||next.username||next.password||next.port)throw Error('Invalid relay');relayOrigin=next.origin+'/pulse-site';base=new URL(relayOrigin);res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end('{"ok":true}');}catch{res.writeHead(400);res.end();}});return;
  }
  if(path.pathname==='/healthz'){res.writeHead(200,{'Content-Type':'text/plain'});return res.end('ok');}
  if(!['GET','HEAD','POST','PUT','PATCH','DELETE','OPTIONS'].includes(req.method)){res.writeHead(405);return res.end();}
  if(!['GET','HEAD','OPTIONS'].includes(req.method)&&req.headers.origin!==origin){res.writeHead(403);return res.end('Недопустимый источник запроса');}
  if(staticRoot&&['GET','HEAD'].includes(req.method)){
   const name=path.pathname==='/'?'index.html':path.pathname.slice(1);
   const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.ttf':'font/ttf','.woff2':'font/woff2','.woff':'font/woff','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'}[extname(name)];
   if(mime&&/^[a-zA-Z0-9_./-]+$/.test(name)&&!name.includes('..')&&!name.startsWith('/')){
    const file=new URL(name,staticRoot);
    if(builtIn[name]||existsSync(file)){
     let data=builtIn[name]?Buffer.from(builtIn[name],'base64'):readFileSync(file);
     if(name==='account.js')data=Buffer.from(data.toString().replaceAll(MUSIC+'/api/avatar/','/pulse-avatar/'));
     res.writeHead(200,{'X-Pulse-UI':builtIn[name]?'packed':'disk','Content-Type':mime,'Cache-Control':'no-cache'});return res.end(data);
    }
   }
  }
  if(registrationDigest&&!relayOrigin){res.writeHead(503,{'Retry-After':'15'});return res.end('Pulse Bridge reconnecting');}
  const avatar=!relayOrigin&&path.pathname.startsWith('/pulse-avatar/');
  if(avatar&&!['GET','HEAD'].includes(req.method)){res.writeHead(405);return res.end();}
  const target=new URL((avatar?music:base).origin+(avatar?'/api/avatar/'+path.pathname.slice('/pulse-avatar/'.length):(relayOrigin?base.pathname.replace(/\/$/,''):'')+path.pathname));target.search=path.search;
  const headers={};for(const [k,v] of Object.entries(req.headers))if(['accept','accept-language','content-type','content-length','cookie','authorization','range','if-range','if-none-match','if-modified-since','origin','referer'].includes(k))headers[k]=v;
  if(relayOrigin){headers['bypass-tunnel-reminder']='Pulse Films';headers['X-Pinggy-No-Screen']='1';}
  headers.host=target.host;headers['accept-encoding']='identity';headers['user-agent']='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  if(headers.origin)headers.origin=relayOrigin?origin:base.origin;
  if(headers.referer)headers.referer=base.origin+'/';
  if(avatar){delete headers.cookie;delete headers.authorization;delete headers.origin;delete headers.referer;}
  const client=target.protocol==='https:'?https:http;
  const upstreamReq=client.request(target,{method:req.method,headers},up=>{
   clearTimeout(timer);
   const out={};for(const [k,v] of Object.entries(up.headers))if(!hop.has(k))out[k]=v;
   if(out.location){const location=new URL(out.location,target);if(location.origin===base.origin)out.location=origin+location.pathname+location.search+location.hash;}
   const patch=!avatar&&path.pathname==='/account.js'&&up.statusCode===200;
   if(patch){delete out['content-length'];delete out.etag;delete out['content-encoding'];out['cache-control']='no-store';const chunks=[];let size=0;up.on('data',c=>{size+=c.length;if(size>1024*1024)up.destroy(Error('Asset too large'));else chunks.push(c);});up.on('end',()=>{res.writeHead(up.statusCode,out);res.end(Buffer.concat(chunks).toString().replaceAll(MUSIC+'/api/avatar/','/pulse-avatar/'));});}
   else{res.writeHead(up.statusCode,out);up.pipe(res);}
   up.on('error',()=>res.destroy());
  });
  const timer=setTimeout(()=>upstreamReq.destroy(Error('Upstream timeout')),30000);
  upstreamReq.on('error',()=>{clearTimeout(timer);if(!res.headersSent){res.writeHead(502,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});res.end('Сервер временно недоступен. Попробуйте ещё раз.');}else res.destroy();});
  res.on('close',()=>upstreamReq.destroy());req.pipe(upstreamReq);
 });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 if(!process.env.PUBLIC_ORIGIN)throw Error('Set PUBLIC_ORIGIN to the public HTTPS address');
 const publicUrl=new URL(process.env.PUBLIC_ORIGIN);if(publicUrl.protocol!=='https:'&&!['127.0.0.1','localhost'].includes(publicUrl.hostname))throw Error('PUBLIC_ORIGIN must use HTTPS');
 createGateway({publicOrigin:publicUrl.origin,staticRoot:new URL('./web/',import.meta.url),registrationDigest:'b5c7c14741eebe0f8e5c23e96a29675ff1f9cbb525339cc7de1674f8554631ee',registrationKey:process.env.RELAY_REGISTRATION_KEY}).listen(Number(process.env.PORT)||8080,'0.0.0.0',()=>console.log('Pulse Films gateway listening'));
}
