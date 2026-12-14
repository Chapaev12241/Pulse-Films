import {accountsApi} from './accounts.mjs';
import {catalogApi} from './catalog.mjs';
// Pulse resolver: public page metadata, public media URLs and a scoped streaming proxy.
const UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const enc=new TextEncoder();
const clean=s=>String(s||'').replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;/g,"'").trim();
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Content-Type,Range','Access-Control-Expose-Headers':'Content-Length,Content-Range,Accept-Ranges','Cache-Control':'no-store'};
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{...cors,'Content-Type':'application/json; charset=utf-8'}});
function publicURL(value){const u=new URL(value);if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.port&&!['80','443'].includes(u.port))throw Error('Нужна обычная ссылка HTTP/HTTPS.');const h=u.hostname.toLowerCase();if(!h.includes('.')||h==='localhost'||h.endsWith('.local')||h.endsWith('.localhost')||h.endsWith('.internal')||h.endsWith('.test')||/^(?:\d{1,3}\.){3}\d{1,3}$/.test(h)||h.includes(':')||h.endsWith('.nip.io')||h.endsWith('.sslip.io'))throw Error('Локальные и служебные адреса не поддерживаются.');return u;}
const mediaHost=h=>['rutube.ru','rtbcdn.ru','vk.com','vkvideo.ru','vk.ru','userapi.com','vkuser.net','vkuseraudio.net','okcdn.ru','vimeocdn.com','akamaized.net','dailymotion.com','dmcdn.net','mycdn.me','ok.ru'].some(d=>h===d||h.endsWith('.'+d));
async function upstream(value,opts={}){const {timeoutMs=20000,...fetchOptions}=opts;let url=publicURL(value);for(let n=0;n<5;n++){const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),timeoutMs);let r;try{r=await fetch(url,{...fetchOptions,headers:{'User-Agent':UA,...opts.headers},redirect:'manual',signal:controller.signal});}finally{clearTimeout(timer);}if(r.status>=300&&r.status<400&&r.headers.get('Location')){url=publicURL(new URL(r.headers.get('Location'),url).href);continue;}if(!r.ok&&r.status!==206)throw Error('Источник ответил HTTP '+r.status);return r;}throw Error('Слишком много перенаправлений.');}
async function limitedText(r,max=6000000){const bytes=await r.arrayBuffer();if(bytes.byteLength>max)throw Error('Ответ источника слишком большой.');const charset=(r.headers.get('Content-Type')||'').match(/charset=([^;]+)/i)?.[1];try{return new TextDecoder(charset||'utf-8').decode(bytes);}catch{return new TextDecoder().decode(bytes);}}
function meta(html,name){const tags=html.match(/<meta\b[^>]*>/gi)||[];for(const tag of tags){const attrs={};for(const m of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g))attrs[m[1].toLowerCase()]=m[2]??m[3];if((attrs.property||attrs.name||'').toLowerCase()===name)return clean(attrs.content);}return '';}
async function extract(source){const u=publicURL(source),host=u.hostname.toLowerCase();let info={title:'Видео',thumbnail:null,duration:null,url:null,kind:null,provider:'web',source:u.href};
 if(['rutube.ru','www.rutube.ru'].includes(host)){const id=u.pathname.match(/\/(?:video|shorts|play\/embed)\/([a-f0-9]{32})/i)?.[1];if(!id)throw Error('Не удалось определить ID видео RUTUBE.');const r=await upstream('https://rutube.ru/api/play/options/'+id+'/?format=json&no_404=true');const d=JSON.parse(await limitedText(r));if(d.drm_token)throw Error('Источник использует DRM. Pulse не может открыть его как обычный поток.');if(!d.video_balancer)throw Error('RUTUBE не предоставил поток. Проверь доступность видео в своём регионе.');const urls=Object.values(d.video_balancer).filter(x=>typeof x==='string'&&/\.m3u8(?:[?#]|$)/i.test(x));if(!urls.length)throw Error('В RUTUBE не найден HLS-поток.');return {...info,title:clean(d.title),thumbnail:d.thumbnail_url,duration:Number(d.duration)/1000,url:urls[0],kind:'hls',provider:'rutube'};}
 if(['vk.com','www.vk.com','m.vk.com','vk.ru','vkvideo.ru','www.vkvideo.ru'].includes(host)){let id=u.pathname.match(/(?:video|clip)(-?\d+_\d+)/)?.[1]||u.searchParams.get('z')?.match(/video(-?\d+_\d+)/)?.[1];if(!id&&u.pathname==='/video_ext.php')id=u.searchParams.get('oid')+'_'+u.searchParams.get('id');if(!/^-?\d+_\d+$/.test(id||''))throw Error('Не удалось определить ID видео VK.');const r=await upstream('https://vk.com/al_video.php',{method:'POST',headers:{'Referer':'https://vk.com/al_video.php','X-Requested-With':'XMLHttpRequest','Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({act:'show',video:id,al:'1'}).toString()});const raw=(await limitedText(r)).replace(/^<!>/,'');const d=JSON.parse(raw);const payload=d.payload?.[1];if(Number(d.payload?.[0])!==0||!Array.isArray(payload))throw Error('VK требует вход или ограничил доступ к этому видео.');const opts=payload.at(-1),v=opts?.player?.params?.[0];if(!v)throw Error('VK не предоставил видеопоток. Попробуй локальную программу Pulse Bridge.');if(v.drm||v.drm_key)throw Error('Это видео защищено DRM.');let url=v.hls_streams||v.hls_fmp4||v.hls||v.hls_ondemand||v.hls_live;let kind='hls';if(!url){const key=Object.keys(v).filter(k=>/^url\d+$/.test(k)).sort((a,b)=>parseInt(b.slice(3))-parseInt(a.slice(3)))[0];url=key&&v[key];kind='direct';}if(!url)throw Error('VK не предоставил совместимый поток.');return {...info,title:clean(opts.mvData?.title||v.md_title||payload[0]),thumbnail:v.jpg||v.jpg_big||null,duration:Number(v.duration)||opts.mvData?.duration,url,kind,provider:'vk'};}
 if(/(^|\.)vimeo\.com$/.test(host)){const id=u.pathname.match(/\/(\d+)(?:\/|$)/)?.[1];if(id){const r=await upstream('https://player.vimeo.com/video/'+id+'/config');const d=JSON.parse(await limitedText(r)),files=d.request?.files;const url=files?.hls?.cdns?.[files.hls.default_cdn]?.url||files?.progressive?.sort((a,b)=>b.height-a.height)[0]?.url;if(url)return {...info,title:clean(d.video?.title),thumbnail:Object.values(d.video?.thumbs||{}).at(-1)||null,duration:d.video?.duration,url,kind:files?.hls?'hls':'direct',provider:'vimeo'};}}
 const r=await upstream(u.href),ct=r.headers.get('Content-Type')||'';
 if(/video\//i.test(ct)||/\.mp4$|\.webm$|\.m4v$/i.test(u.pathname)){r.body?.cancel();return {...info,title:decodeURIComponent(u.pathname.split('/').pop()||'Видео'),url:u.href,kind:'direct'};}
 if(/mpegurl/i.test(ct)||/\.m3u8$/i.test(u.pathname)){r.body?.cancel();return {...info,title:decodeURIComponent(u.pathname.split('/').pop()||'HLS-видео'),url:u.href,kind:'hls'};}
 if(!/html|text\//i.test(ct)){r.body?.cancel();throw Error('Ссылка не ведёт на поддерживаемую страницу или видео.');}
 const html=await limitedText(r);info.title=meta(html,'og:title')||clean(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1])||'Видео';const thumb=meta(html,'og:image');try{info.thumbnail=thumb?publicURL(new URL(thumb,u).href).href:null;}catch{}
 const media=meta(html,'og:video:url')||meta(html,'og:video:secure_url')||meta(html,'og:video')||html.match(/<(?:video|source)\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/i)?.[1];
 if(media){const url=publicURL(new URL(media.replace(/&amp;/g,'&'),u).href).href;if(/\.(?:mp4|webm|m4v|mov|m3u8)(?:[?#]|$)/i.test(url))return {...info,url,kind:/\.m3u8(?:[?#]|$)/i.test(url)?'hls':'direct'};}
 return {...info,error:'Название и обложка найдены, но видеопоток этой страницы не извлечён. Для этого сервиса используй Pulse Bridge с yt-dlp.',metadataOnly:true};
}



let bridgePointer=null,bridgePointerAt=0;
async function bridgeEnvironment(env){if(env.BUCKET&&Date.now()-bridgePointerAt>10000){try{const object=await env.BUCKET.get('private/bridge.json');bridgePointer=object?(await object.json()).origin:null;bridgePointerAt=Date.now();}catch{}}return bridgePointer?{...env,BRIDGE_ORIGIN:bridgePointer}:env;}

function isBridgeURL(value,env){try{return !!env.BRIDGE_ORIGIN&&new URL(value).origin===new URL(env.BRIDGE_ORIGIN).origin;}catch{return false;}}
async function bridgeRequest(path,env,options={}){if(!env.BRIDGE_ORIGIN||!env.BRIDGE_TOKEN)throw Error('Pulse Bridge сейчас недоступен.');const r=await upstream(new URL(path,env.BRIDGE_ORIGIN).href,{...options,headers:{'X-Pinggy-No-Screen':'1',Authorization:'Bearer '+env.BRIDGE_TOKEN,...options.headers}});return JSON.parse(await limitedText(r,18000000));}
async function resolveSource(url,env){
 if(env?.BRIDGE_ORIGIN){try{const info=await bridgeRequest('/api/resolve',env,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url})});if(info.url){info.url=new URL(info.url,env.BRIDGE_ORIGIN).href;info.sourceProvider=info.provider;info.provider='bridge';info.bridgeResolved=true;return info;}}catch{}}
 return enrichMedia(await extract(url));
}
async function sourceSearch(query,page,env){
 // Search is read-only: retry transient upstream/tunnel failures, then try the cloud route.
 for(let attempt=0;attempt<3;attempt++){
  try{
   if(env?.BRIDGE_ORIGIN&&attempt<2)return await bridgeRequest('/api/source-search?'+new URLSearchParams({q:query,page:String(page)}),env,{timeoutMs:8000});
   const r=await upstream('https://rutube.ru/api/search/video/?'+new URLSearchParams({query,page:String(page),limit:'100'}),{timeoutMs:8000,headers:{Referer:'https://rutube.ru/',Accept:'application/json'}});
   return JSON.parse(await limitedText(r,15000000));
  }catch(error){if(attempt<2)await new Promise(resolve=>setTimeout(resolve,250*(attempt+1)));}
 }
 throw Error('Поиск временно недоступен. Повтори название через минуту.');
}

async function enrichMedia(info){
 if(info.bridgeResolved)return info;
 info.qualities=[];info.audioTracks=[];
 if(info.kind==='hls'&&info.url){try{const r=await upstream(info.url,{headers:{Referer:info.provider==='vk'?'https://vk.com/':'https://rutube.ru/'}});const manifest=await limitedText(r,2500000);info.qualities=[...new Set([...manifest.matchAll(/RESOLUTION=\d+x(\d+)/g)].map(m=>Number(m[1])))].sort((a,b)=>b-a);for(const line of manifest.split(/\r?\n/)){if(!line.startsWith('#EXT-X-MEDIA:')||!line.includes('TYPE=AUDIO'))continue;const name=line.match(/NAME="([^"]+)"/)?.[1]||line.match(/LANGUAGE="([^"]+)"/)?.[1]||'Основная';if(!info.audioTracks.includes(name))info.audioTracks.push(name);}}catch{}}
 if(info.url&&!info.audioTracks.length)info.audioTracks=['Основная'];return info;
}
async function searchVideos(query,kind='film',env={}){
 query=String(query||'').trim().slice(0,200);if(query.length<2)throw Error('Напиши название и, если знаешь, год.');
 const d=await sourceSearch(query,1,env);const words=query.toLowerCase().replace(/[^a-zа-яё0-9 ]/gi,' ').split(/\s+/).filter(Boolean);const year=query.match(/\b((?:19|20)\d{2})\b/)?.[1];
 const list=(d.results||[]).filter(x=>x.video_url&&x.duration>45&&!x.is_livestream&&(kind!=='film'||x.duration>=2400&&!/обзор|трейлер|реакция|пересказ|прохождение|саундтрек|клип|тизер|review|trailer|reaction|gameplay|soundtrack/i.test(x.title||''))&&(kind!=='trailer'||x.duration<=900)).map(x=>({...x,score:words.reduce((n,w)=>n+(x.title||'').toLowerCase().includes(w)*4,0)+(year&&(x.title||'').includes(year)?8:0)-(x.duration<600&& !/трейлер|trailer/i.test(query)?10:0)})).sort((a,b)=>b.score-a.score).slice(0,5);
 const found=await Promise.all(list.map(async x=>{try{const info=await resolveSource(x.video_url,env);return {...info,source:x.video_url,score:x.score,maxHeight:info.qualities[0]||0};}catch{return null;}}));
 return found.filter(x=>x?.url).sort((a,b)=>b.score-a.score||b.maxHeight-a.maxHeight);
}

function episodeNumbers(title){
 let m=title.match(/\bS(\d{1,2})\s*E(\d{1,4})\b/i);if(m)return {season:Number(m[1]),episode:Number(m[2])};
 const season=title.match(/(\d{1,2})\s*(?:сезон|season)/i)?.[1]||title.match(/(?:сезон|season)\s*(\d{1,2})/i)?.[1]||'1';
 const episode=title.match(/(\d{1,4})\s*(?:серия|серии|эпизод|episode)/i)?.[1]||title.match(/(?:серия|серии|эпизод|episode|\bep\.?)[ .:_-]*(\d{1,4})/i)?.[1];
 return episode?{season:Number(season),episode:Number(episode)}:null;
}
async function searchSeries(query,env={}){
 query=String(query||'').trim().slice(0,200);if(query.length<2)throw Error('Напиши название сериала или аниме.');const requestedSeason=Number(query.match(/(\d{1,2})\s*сезон/i)?.[1]||query.match(/сезон\s*(\d{1,2})/i)?.[1])||null;const words=query.toLowerCase().replace(/[^a-zа-яё0-9 ]/gi,' ').split(/\s+/).filter(w=>w.length>2&&!['сезон','серия','season','episode'].includes(w));
 let results=[];for(let page=1;page<=6;page++){const data=await sourceSearch(query,page,env);results.push(...(data.results||[]));if(!data.has_next)break;}
 const parsed=[];for(const x of results){const n=episodeNumbers(x.title||'');if(!n||requestedSeason&&n.season!==requestedSeason||!x.video_url||x.duration<240||x.duration>14400||n.episode<1||n.episode>3000)continue;const match=words.reduce((v,w)=>v+(x.title||'').toLowerCase().includes(w),0);if(words.length&&match<Math.max(1,Math.floor(words.length*.6)))continue;parsed.push({...x,...n,score:match,channel:String(x.author?.id||'')});}
 if(!parsed.length){const data=await sourceSearch(query+' 1 серия',1,env);for(const x of data.results||[]){const n=episodeNumbers(x.title||'');if(n&&(!requestedSeason||n.season===requestedSeason)&&x.video_url&&x.duration>=240)parsed.push({...x,...n,score:0,channel:String(x.author?.id||'')});}}
 if(!parsed.length)throw Error('Не удалось найти размеченные серии. Добавь сезон к названию или пришли ссылку на первую серию.');
 const channels=new Map();for(const x of parsed){if(!channels.has(x.channel))channels.set(x.channel,new Set());channels.get(x.channel).add(x.season+':'+x.episode);}const preferred=[...channels].sort((a,b)=>b[1].size-a[1].size)[0]?.[0];
 parsed.sort((a,b)=>b.score-a.score||(b.channel===preferred)-(a.channel===preferred)||Number(/1080|2160|4k/i.test(b.title))-Number(/1080|2160|4k/i.test(a.title)));
 const unique=new Map();for(const x of parsed){const key=x.season+':'+x.episode;if(!unique.has(key))unique.set(key,x);}const chosen=[...unique.values()].sort((a,b)=>a.season-b.season||a.episode-b.episode).slice(0,500);
 const episodes=chosen.map(x=>({title:'Сезон '+x.season+' · Серия '+x.episode,url:x.video_url,season:x.season,number:x.episode}));let firstInfo;try{firstInfo=await resolveSource(episodes[0].url,env);}catch{}
 return {title:query,thumbnail:firstInfo?.thumbnail||chosen[0].thumbnail_url,duration:firstInfo?.duration||chosen[0].duration,episodes,episodeCount:episodes.length,seasonCount:new Set(chosen.map(x=>x.season)).size,qualities:firstInfo?.qualities||[],audioTracks:firstInfo?.audioTracks||[],url:firstInfo?.url||episodes[0].url,kind:firstInfo?.kind||'hls'};
}

const officialDescriptions=new Map();
function filmName(title){return clean(title).replace(/\([^)]*(?:трейлер|trailer|тизер|teaser|19\d{2}|20\d{2})[^)]*\)/gi,' ').replace(/(?:официальный|русский|дублированный|official|russian|трейлер|trailer|тизер|teaser|\b(?:19|20)\d{2}\b|4k|1080p|hd)/gi,' ').replace(/[|·]/g,' ').replace(/\s+/g,' ').trim();}
function descriptionText(value){const text=clean(value).replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n))).replace(/&nbsp;/g,' ').replace(/\s+/g,' ').trim();if(text.length<45||/https?:|www\.|ozon|сертификат|промокод|прой[дт].*опрос|скидк|розыгрыш|subscribe|sign up|newsletter|privacy policy|book tickets|find screenings|watch the trailer/i.test(text))return '';return text.slice(0,1200);}
async function officialTrailer(title){
 const query=filmName(title);if(!query)return {description:''};
 const cached=officialDescriptions.get(query);if(cached&&cached.until>Date.now())return cached.value;
 let value={description:''};
 try{
  const options={timeoutMs:4000,headers:{'User-Agent':'PulseFilms/1.4 (official movie metadata)'}};
  // Verified publisher site for the current Sonic film; never follow uploader links.
  let official=/^(?:соник\s*4|sonic(?: the hedgehog)?\s*4)\b/i.test(query)?'https://www.sonicthehedgehogmovie.com/':null;
  let label=official?'Sonic The Hedgehog 4':null;
  if(!official){
   const search=await upstream('https://www.wikidata.org/w/api.php?'+new URLSearchParams({action:'wbsearchentities',search:query,language:/[а-яё]/i.test(query)?'ru':'en',format:'json',limit:'1'}),options);
   const id=JSON.parse(await limitedText(search,500000)).search?.[0]?.id;
   if(id){
    const response=await upstream('https://www.wikidata.org/w/api.php?'+new URLSearchParams({action:'wbgetentities',ids:id,props:'claims|labels',languages:'ru|en',format:'json'}),options);
    const entity=JSON.parse(await limitedText(response,1000000)).entities?.[id];
    const filmEntity=entity?.claims?.P31?.some(x=>['Q11424','Q5398426','Q24862','Q202866','Q20650540','Q581714'].includes(x.mainsnak?.datavalue?.value?.id));
    official=filmEntity&&entity?.claims?.P856?.map(x=>x.mainsnak?.datavalue?.value).find(x=>typeof x==='string'&&x.startsWith('https://'));
    label=entity?.labels?.en?.value||entity?.labels?.ru?.value||query;
   }
  }
  if(official){
   const page=await upstream(official,options),html=await limitedText(page,2500000);
   const pageTitle=meta(html,'og:title')||clean(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]);
   const words=label.toLowerCase().split(/[^a-zа-яё0-9]+/).filter(x=>x.length>2||/^\d+$/.test(x));
   const correct=words.length&&words.filter(x=>pageTitle.toLowerCase().includes(x)).length>=Math.ceil(words.length*.6)&&!words.filter(x=>/^\d+$/.test(x)).some(x=>!pageTitle.includes(x));
   if(correct){
    let description='';
    for(const m of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)){
     try{const parsed=JSON.parse(m[1]);const objects=[...(Array.isArray(parsed)?parsed:[parsed]),...(parsed['@graph']||[])];for(const object of objects)if(['Movie','TVSeries'].includes(object['@type']))description=descriptionText(object.description||'')||description;}catch{}
    }
    description=description||descriptionText(meta(html,'og:description')||meta(html,'description'));
    value={description,descriptionSourceUrl:page.url||official,descriptionSourceTitle:pageTitle};
   }
  }
 }catch{}
 officialDescriptions.set(query,{until:Date.now()+3600000,value});if(officialDescriptions.size>100)officialDescriptions.delete(officialDescriptions.keys().next().value);
 return value;
}

function limitMasterQuality(playlist,height){if(height==='best')height=Math.max(0,...Array.from(playlist.matchAll(/RESOLUTION=\d+x(\d+)/gi),m=>Number(m[1])));else height=Number(height);if(!height||!playlist.includes('#EXT-X-STREAM-INF:'))return playlist;const lines=playlist.split(/\r?\n/),result=[];for(let i=0;i<lines.length;i++){if(lines[i].startsWith('#EXT-X-STREAM-INF:')){const h=Number(lines[i].match(/RESOLUTION=\d+x(\d+)/)?.[1]);const pair=[lines[i]];while(i+1<lines.length){pair.push(lines[++i]);if(lines[i]&&!lines[i].startsWith('#'))break;}if(h===height)result.push(...pair);}else result.push(lines[i]);}return result.join('\n');}

function b64(bytes){let s='';for(const b of new Uint8Array(bytes))s+=String.fromCharCode(b);return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
function unb64(s){return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));}
let signingSecret,signingKey;function key(secret){if(secret!==signingSecret){signingSecret=secret;signingKey=crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);}return signingKey;}
async function tokenFor(data,secret){const payload=b64(enc.encode(JSON.stringify(data)));return payload+'.'+b64(await crypto.subtle.sign('HMAC',await key(secret),enc.encode(payload)));}
async function tokenData(token,secret){const [p,s]=String(token||'').split('.');if(!p||!s||token.length>24000||!await crypto.subtle.verify('HMAC',await key(secret),unb64(s),enc.encode(p)))throw Error('Недействительная ссылка потока. Открой видео заново.');const d=JSON.parse(new TextDecoder().decode(unb64(p)));if(d.exp<Date.now())throw Error('Срок ссылки истёк. Открой видео заново.');publicURL(d.url);return d;}
const recent=new Map();
const playlistCache=new Map();let playlistCacheBytes=0;
function keepPlaylist(cacheKey,body,headers,expiry){
 const size=body.length*2;if(size>2000000)return;
 const old=playlistCache.get(cacheKey);if(old){playlistCacheBytes-=old.size;playlistCache.delete(cacheKey);}
 playlistCache.set(cacheKey,{body,headers,expiry,size});playlistCacheBytes+=size;
 while(playlistCacheBytes>16000000||playlistCache.size>64){const first=playlistCache.keys().next().value;playlistCacheBytes-=playlistCache.get(first).size;playlistCache.delete(first);}
}

export async function api(request,env,ctx){const accountResponse=await accountsApi(request,env);if(accountResponse)return accountResponse;env=await bridgeEnvironment(env);const u=new URL(request.url);if(request.method==='OPTIONS')return new Response(null,{status:204,headers:cors});try{
 if(u.pathname.startsWith('/api/telegram/')||['/api/catalog','/api/trailers','/api/item'].includes(u.pathname))return catalogApi(request,env,ctx,{officialTrailer,extract:url=>resolveSource(url,env),searchVideos:(q,k)=>searchVideos(q,k,env),searchSeries:q=>searchSeries(q,env),json,publicURL});
 if(u.pathname==='/api/health')return json({ok:true,engine:'Pulse Resolver',providers:['VK','RUTUBE','Vimeo','HTML5','MP4','WebM','HLS'],bridge:true});
 if(!env.STREAM_SECRET)return json({error:'Сервер потоков ещё не настроен.'},503);
 if(u.pathname==='/api/bridge/register'){if(request.method!=='POST'||!env.BRIDGE_TOKEN||(request.headers.get('X-Pulse-Bridge-Key')||request.headers.get('Authorization')?.replace(/^Bearer /,''))!==env.BRIDGE_TOKEN)return json({error:'Access denied'},403);const body=await request.json();const origin=publicURL(body.origin).origin;if(!origin.startsWith('https://')||!env.BUCKET)return json({error:'Invalid origin'},400);await env.BUCKET.put('private/bridge.json',JSON.stringify({origin,updated:Date.now()}));bridgePointer=origin;bridgePointerAt=Date.now();return json({ok:true});}
 if(u.pathname==='/api/search'){const items=await searchVideos(u.searchParams.get('q'),'film',env);return json({items:items.map(x=>({title:x.title,url:x.source,image:x.thumbnail,qualities:x.qualities,audioTracks:x.audioTracks}))});}
 if(u.pathname==='/api/resolve'){
  if(request.method!=='POST')return json({error:'Требуется POST.'},405);
  const ip=request.headers.get('CF-Connecting-IP')||'local';const now=Date.now();const previous=recent.get(ip)||{time:now,count:0};if(now-previous.time>60000){previous.time=now;previous.count=0;}if(++previous.count>30)return json({error:'Слишком много ссылок. Подожди минуту.'},429);recent.set(ip,previous);if(recent.size>5000)recent.clear();
  const body=await request.text();if(body.length>8000)return json({error:'Ссылка слишком длинная.'},400);const input=JSON.parse(body);const info=await resolveSource(String(input.url||''),env);
  if(info.url){const original=publicURL(info.url);const canProxy=mediaHost(original.hostname)||isBridgeURL(original.href,env);info.url=canProxy?'/api/stream?t='+await tokenFor({url:original.href,exp:now+8*3600000,provider:info.provider},env.STREAM_SECRET):original.href;info.proxied=canProxy;}
  return json(info);
 }
 if(u.pathname==='/api/stream'){
  if(!['GET','HEAD'].includes(request.method))return json({error:'Метод не поддерживается.'},405);
  const d=await tokenData(u.searchParams.get('t'),env.STREAM_SECRET);const target=publicURL(d.provider==='bridge'&&env.BRIDGE_ORIGIN?new URL(new URL(d.url).pathname+new URL(d.url).search,env.BRIDGE_ORIGIN).href:d.url);if(!mediaHost(target.hostname)&&!isBridgeURL(target.href,env))throw Error('Этот CDN не поддерживает потоковый прокси.');
  const playlistKey=target.href+'|'+(u.searchParams.get('quality')||'');const cachedPlaylist=playlistCache.get(playlistKey);if(request.method==='GET'&&cachedPlaylist&&cachedPlaylist.expiry>Date.now())return new Response(cachedPlaylist.body,{headers:cachedPlaylist.headers});
  const headers={...(isBridgeURL(target.href,env)?{'X-Pinggy-No-Screen':'1',Authorization:'Bearer '+env.BRIDGE_TOKEN}:{}),'Referer':d.provider==='vk'?'https://vk.com/':d.provider==='rutube'?'https://rutube.ru/':'https://vimeo.com/'};if(request.headers.get('Range'))headers.Range=request.headers.get('Range');
  const r=await upstream(target.href,{method:request.method,headers});const ct=r.headers.get('Content-Type')||'';const responseHeaders={...cors,'Content-Type':ct||'application/octet-stream','Accept-Ranges':'bytes','Cache-Control':'private, max-age=300'};
  if(/mpegurl/i.test(ct)||/\.m3u8(?:[?#]|$)/i.test(target.href)){
   const playlist=limitMasterQuality(await limitedText(r,2500000),u.searchParams.get('quality'));if(!playlist.trimStart().startsWith('#EXTM3U'))throw Error('Источник вернул некорректный HLS-плейлист.');
   const wrap=async value=>{const dest=publicURL(new URL(value,r.url||target).href);if(!mediaHost(dest.hostname)&&!isBridgeURL(dest.href,env))throw Error('В плейлисте указан неподдерживаемый CDN.');return '/api/stream?t='+await tokenFor({...d,url:dest.href},env.STREAM_SECRET);};
   const lines=await Promise.all(playlist.split(/\r?\n/).map(async line=>{if(line&&!line.startsWith('#'))return wrap(line.trim());const matches=[...line.matchAll(/URI="([^"]+)"/g)];for(const m of matches)line=line.replace(m[0],'URI="'+await wrap(m[1])+'"');return line;}));
   const body=lines.join('\n'),playlistHeaders={...responseHeaders,'Content-Type':'application/vnd.apple.mpegurl'};
   if(playlist.includes('#EXT-X-ENDLIST')||playlist.includes('#EXT-X-STREAM-INF:'))keepPlaylist(playlistKey,body,playlistHeaders,Math.min(d.exp,Date.now()+180000));else playlistHeaders['Cache-Control']='no-store';
   return new Response(body,{headers:playlistHeaders});
  }
  for(const name of ['Content-Length','Content-Range','ETag']){const value=r.headers.get(name);if(value)responseHeaders[name]=value;}
  return new Response(r.body,{status:r.status,headers:responseHeaders});
 }
 return json({error:'Неизвестный метод.'},404);
 }catch(error){return json({error:String(error.message||error).slice(0,600)},422);}}
