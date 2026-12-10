const MUSIC='https://pulse-vibe-music.desyatnichenkoiosyf2.chatgpt.site';
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const reply=(body,status=200,extra={})=>new Response(JSON.stringify(body),{status,headers:{...headers,...extra}});
function token(request){return request.headers.get('Cookie')?.match(/(?:^|; )pulse_session=([a-f0-9]{64})(?:;|$)/)?.[1]||'';}
async function music(path,session,options={}){const r=await fetch(MUSIC+path,{...options,headers:{'Content-Type':'application/json',...(session?{Authorization:'Bearer '+session}:{}),...options.headers},signal:AbortSignal.timeout(15000),redirect:'manual'});if(r.status>=300&&r.status<400)throw Error('Сервер аккаунтов временно недоступен');const d=await r.json();if(!r.ok)throw Object.assign(Error(d.error||'Pulse временно недоступен'),{status:r.status});return d;}
const cookie=t=>'pulse_session='+t+'; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age='+(t?2592000:0);
async function identity(session){if(!session)return null;const d=await music('/api/auth/me',session);return d.authenticated?d.user:null;}
export async function accountsApi(request,env){const u=new URL(request.url);if(!u.pathname.startsWith('/api/account/'))return null;
 try{
 const write=request.method!=='GET';if(write&&request.headers.get('Origin')!==u.origin)return reply({error:'Недопустимый источник запроса'},403);
 const session=token(request),path=u.pathname.slice('/api/account/'.length);
 if(['login','register','reset','verify'].includes(path)&&request.method==='POST'){
  const body=await request.text();if(body.length>3000)return reply({error:'Слишком большой запрос'},413);
  const input=JSON.parse(body),data=path==='verify'?input:{...input,purpose:path};
  const d=await music('/api/auth/code/'+(path==='verify'?'verify':'start'),'',{method:'POST',body:JSON.stringify(data)});
  if(d.token){if(!/^[a-f0-9]{64}$/.test(d.token))throw Error('Неверный ответ Pulse');return reply({user:d.user},200,{'Set-Cookie':cookie(d.token)});}
  return reply(d);
 }
 if(path==='logout'&&request.method==='POST'){if(session)await music('/api/auth/logout',session,{method:'POST'}).catch(()=>{});return reply({ok:true},200,{'Set-Cookie':cookie('')});}
 const user=await identity(session);if(!user)return reply({authenticated:false},path==='me'?200:401);
 if(path==='me'&&request.method==='GET'){const d=await music('/api/community/me',session);return reply({authenticated:true,user,profile:d.profile});}
 if(path==='profile'&&request.method==='POST'){const body=await request.text();if(body.length>4000)return reply({error:'Слишком большой запрос'},413);return reply(await music('/api/community/profile',session,{method:'POST',body}));}
 if(path==='avatar'&&request.method==='POST'){const bytes=await request.arrayBuffer();if(bytes.byteLength>256000)return reply({error:'Фото должно быть до 250 КБ'},413);return reply(await music('/api/community/avatar',session,{method:'POST',body:bytes,headers:{'Content-Type':request.headers.get('Content-Type')||'image/jpeg'}}));}
 if(path==='library'&&env.BUCKET){const key='accounts/'+user.id+'/library.json';
  if(request.method==='GET'){const object=await env.BUCKET.get(key);return reply(object?await object.json():{favorites:[],progress:{}});}
  if(request.method==='POST'){const raw=await request.text();if(raw.length>250000)return reply({error:'Библиотека слишком большая'},413);const d=JSON.parse(raw);const favorites=Array.isArray(d.favorites)?[...new Set(d.favorites.filter(x=>typeof x==='string'&&x.length<150))].slice(0,2000):[];const progress={};for(const [id,p] of Object.entries(d.progress||{}).slice(0,3000))if(id.length<180&&Number.isFinite(p.time)&&Number.isFinite(p.duration)&&p.time>=0&&p.duration>0)progress[id]={time:p.time,duration:p.duration,ep:p.ep,updated:Math.min(Number(p.updated)||0,Date.now())};await env.BUCKET.put(key,JSON.stringify({favorites,progress}));return reply({ok:true});}
 }
 return reply({error:'Не найдено'},404);
 }catch(error){return reply({error:error.message||'Pulse временно недоступен'},error.status||502);}
}
