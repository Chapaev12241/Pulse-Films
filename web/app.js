'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const labels={film:'Фильм',series:'Сериал',ai:'ИИ-сериал',anime:'Аниме'};
const KEY='pulse-films-v1';
const retiredDemoIds=new Set(['sintel','bunny']);

let db={items:[],favorites:[],progress:{}};let storageAvailable=true;
try{const raw=localStorage.getItem(KEY);if(raw)db=validateDB(JSON.parse(raw));}catch(e){storageAvailable=false;}
let inspectGeneration=0,nativeVariants=[],nativeMaster='',heroItem=null,sharedItems=[],trailerItems=[],featuredId=null,heroHls=null,removedCatalog=[];const resolutionCache=new Map();
let view='home',filter='all',editing=null,detail=null,active=null,activeEpisode=0,hls=null,pendingFile=null,localFiles=new Map(),installPrompt=null,lastSaved=0,toastTimer;
function text(el,value){el.textContent=value??'';return el;}
function el(tag,cls,value){const n=document.createElement(tag);if(cls)n.className=cls;if(value!==undefined)text(n,value);return n;}
function icon(name){const n=document.createElementNS('http://www.w3.org/2000/svg','svg'),u=document.createElementNS(n.namespaceURI,'use');u.setAttribute('href','#i-'+name);n.append(u);return n;}
function toast(message){text($('#toast'),message);$('#toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').hidden=true,4200);}
function save(){try{localStorage.setItem(KEY,JSON.stringify(db));return true;}catch(e){toast('Не удалось сохранить коллекцию: хранилище браузера заполнено или отключено. Сделай экспорт.');return false;}}
function parseSource(value){const u=new URL(value);if(!['https:','http:'].includes(u.protocol)||u.username||u.password)throw Error('Используй обычную HTTP/HTTPS-ссылку на видео.');if(location.protocol==='https:'&&u.protocol==='http:')throw Error('Нужна HTTPS-ссылка: браузер блокирует незащищённое видео.');if(['rutube.ru','www.rutube.ru'].includes(u.hostname.toLowerCase())){const match=u.pathname.match(/^\/(?:video|shorts|play\/embed)\/([a-f0-9]{32})\/?$/i);if(!match)throw Error('Нужна ссылка RUTUBE вида rutube.ru/video/ID/ или ссылка встраивания.');const embed=new URL('https://rutube.ru/play/embed/'+match[1]+'/');return {kind:'rutube',label:'RUTUBE',url:u.href,embed:embed.href};}const vk=['vkvideo.ru','vk.com','vk.ru','www.vkvideo.ru','www.vk.com','www.vk.ru','m.vk.com'].includes(u.hostname.toLowerCase());if(vk){let m=u.pathname.match(/^\/video(-?\d+)_(\d+)\/?$/);if(!m&&u.searchParams.get('z'))m=u.searchParams.get('z').match(/^video(-?\d+)_(\d+)/);let oid,id,hash;if(m){[,oid,id]=m;}else if(u.pathname==='/video_ext.php'){oid=u.searchParams.get('oid');id=u.searchParams.get('id');hash=u.searchParams.get('hash');}if(!/^-?\d+$/.test(oid||'')||!/^\d+$/.test(id||''))throw Error('Нужна ссылка вида vkvideo.ru/video-123_456 или ссылка из кода встраивания VK.');const embed=new URL('https://vkvideo.ru/video_ext.php');embed.searchParams.set('oid',oid);embed.searchParams.set('id',id);embed.searchParams.set('hd','2');if(hash&&/^[a-zA-Z0-9]+$/.test(hash))embed.searchParams.set('hash',hash);return {kind:'vk',label:'VK Видео',url:u.href,embed:embed.href};}return {kind:/\.m3u8(?:$|[?#])/i.test(u.href)?'hls':/\.(?:mp4|webm|m4v|mov|ogv|ogg)(?:$|[?#])/i.test(u.href)?'direct':'web',url:u.href};}
function validateDB(value){if(!value||!Array.isArray(value.items)||value.items.length>2000)throw Error('Некорректный файл коллекции.');const ids=new Set();const items=value.items.filter(x=>!retiredDemoIds.has(x?.id)&&!String(x?.bundled||'').includes('-trailer.')).map(x=>{if(!x||typeof x.id!=='string'||!x.id||x.id.length>120||ids.has(x.id)||typeof x.title!=='string'||!x.title.trim()||x.title.length>160||!labels[x.type])throw Error('Некорректная запись в коллекции.');ids.add(x.id);const clean={id:x.id,title:x.title.trim(),type:x.type,year:Number(x.year)||null,description:String(x.description||'').slice(0,1500),added:Number(x.added)||Date.now(),local:!!x.local};if(x.url)clean.url=parseSource(x.url).url;if(x.image&&/^https?:/.test(x.image)){try{clean.image=new URL(x.image).href;}catch{}}if(Number.isFinite(x.duration))clean.duration=x.duration;if(x.episodes!==undefined){if(!Array.isArray(x.episodes)||x.episodes.length>500)throw Error('Некорректный список серий.');clean.episodes=x.episodes.map(e=>{if(!e||!e.url||typeof e.title!=='string')throw Error('Некорректная серия.');return {title:e.title.slice(0,160),url:parseSource(e.url).url};});}if(!clean.local&&!clean.url&&!clean.episodes?.length)throw Error('У видео отсутствует источник.');return clean;});const progress={};if(value.progress&&typeof value.progress==='object'){for(const [k,p]of Object.entries(value.progress)){if(!retiredDemoIds.has(k.split(':')[0])&&p&&Number.isFinite(p.time)&&p.time>=0&&Number.isFinite(p.duration)&&p.duration>0)progress[k]={time:Math.min(p.time,p.duration),duration:p.duration,updated:Number(p.updated)||0};}}return {items,favorites:Array.isArray(value.favorites)?value.favorites.filter(id=>typeof id==='string'&&id.length<150&&!retiredDemoIds.has(id)):[],progress};}
function progressKey(item,ep=0){return item.id+':'+ep;}
function latestProgress(item){let best=null;for(const [key,p]of Object.entries(db.progress)){if(key.startsWith(item.id+':')&&(!best||p.updated>best.updated))best={...p,ep:Number(key.slice(item.id.length+1))||0};}return best;}
function pluralEpisodes(n){return n%100>=11&&n%100<=14?'серий':n%10===1?'серия':n%10>=2&&n%10<=4?'серии':'серий';}
function libraryItems(){const ids=new Set(db.items.map(x=>x.id));return [...db.items,...sharedItems.filter(x=>!ids.has(x.id))].filter(x=>!removedCatalog.includes(x.id));}
function isSaved(id){return db.favorites.includes(id);}
function toggleSave(id){db.favorites=isSaved(id)?db.favorites.filter(x=>x!==id):[...db.favorites,id];save();render();if(detail?.id===id)text($('#detailSave'),isSaved(id)?'В списке':'Буду смотреть');text($('#heroSave'),heroItem&&isSaved(heroItem.id)?'В списке':'Буду смотреть');}
function setView(next){view=next;filter='all';$('#search').value='';render();if(!matchMedia('(prefers-reduced-motion: reduce)').matches)$('.library').animate([{opacity:0,transform:'translateY(12px)'},{opacity:1,transform:'translateY(0)'}],{duration:280,easing:'ease-out'});startHero();}
function render(){const q=$('#search').value.trim().toLocaleLowerCase('ru');const names={home:'Сейчас в Pulse',film:'Фильмы',series:'Сериалы',ai:'ИИ-сериалы',anime:'Аниме',favorites:'Буду смотреть',history:'Продолжить просмотр'};text($('#sectionTitle'),q?'Результаты поиска':names[view]);renderResume();text($('#sectionNote'),view==='ai'?'Истории, созданные с помощью ИИ':'Твоя видеотека');$('#hero').hidden=view!=='home'||!!q||!heroItem;$('#homeExtras').hidden=view!=='home'||!!q;$('.filters').hidden=!['home','favorites','history'].includes(view);$$('[data-view]').forEach(n=>{n.classList.toggle('active',n.dataset.view===view);n.setAttribute('aria-current',n.dataset.view===view?'page':'false');});$$('[data-filter]').forEach(n=>{n.classList.toggle('selected',n.dataset.filter===filter);n.setAttribute('aria-pressed',String(n.dataset.filter===filter));});let items=libraryItems().filter(x=>(!labels[view]||x.type===view)&&(view!=='favorites'||isSaved(x.id))&&(view!=='history'||latestProgress(x))&&(filter==='all'||x.type===filter)&&(!q||(x.title+' '+x.description).toLocaleLowerCase('ru').includes(q)));const sort=$('#sort').value;items.sort(sort==='title'?(a,b)=>a.title.localeCompare(b.title,'ru'):sort==='progress'?(a,b)=>(latestProgress(b)?.updated||0)-(latestProgress(a)?.updated||0):(a,b)=>b.added-a.added);text($('#count'),items.length+' видео');$('#grid').replaceChildren();for(const item of items){const card=el('article','movie-card');const open=el('button','card-open');open.setAttribute('aria-label','Подробнее о '+item.title);const poster=el('div','poster');poster.style.setProperty('--poster',item.type==='ai'?'#42375a':item.type==='series'?'#223c43':'#302b3d');if(item.image){const img=el('img');img.src=item.image;img.alt='';img.loading='lazy';img.addEventListener('error',()=>img.remove());poster.append(img);}poster.append(el('span','poster-word'+(item.image?'':' generic'),item.image?item.title.split(' ·')[0]:item.url&&parseSource(item.url).label?parseSource(item.url).kind==='vk'?'VK':'RUTUBE':item.title[0]));poster.append(el('span','poster-badge',item.bundled?'Трейлер':labels[item.type]));const overlay=el('span','card-play');overlay.append(icon('play'));poster.append(overlay);const p=latestProgress(item);if(p){const track=el('div','progress-track');const fill=el('span');fill.style.width=Math.min(100,p.time/p.duration*100)+'%';track.append(fill);poster.append(track);}open.append(poster,el('span','card-title',item.title),el('span','card-meta',[item.year,(item.episodes?.length||item.episodeCount)?(item.episodes?.length||item.episodeCount)+' '+pluralEpisodes(item.episodes?.length||item.episodeCount):item.duration?formatTime(latestProgress(item)?.duration||item.duration):labels[item.type]].filter(Boolean).join(' · ')));open.onclick=()=>showDetail(item.id);open.addEventListener('pointerenter',()=>warmup(item),{once:true});const heart=el('button','save-card'+(isSaved(item.id)?' saved':''));heart.append(icon('heart'));heart.setAttribute('aria-label',(isSaved(item.id)?'Убрать из списка: ':'Буду смотреть: ')+item.title);heart.setAttribute('aria-pressed',String(isSaved(item.id)));heart.onclick=()=>toggleSave(item.id);const info=el('button','info-card');info.append(icon('info'));info.setAttribute('aria-label','О фильме: '+item.title);info.onclick=()=>showDetail(item.id);card.append(open,heart,info);$('#grid').append(card);}$('#empty').hidden=!!items.length;text($('#emptyTitle'),q?'Ничего не найдено':view==='favorites'?'Сохрани историю на вечер':view==='history'?'Продолжим с того же места':view==='ai'?'Твои ИИ-сериалы будут здесь':'Здесь начнётся твоя коллекция');text($('#emptyText'),q?'Попробуй другое название.':view==='favorites'?'Нажми на сердечко у фильма, который хочешь посмотреть.':view==='history'?'Открой видео в Pulse Player — приложение запомнит момент.':'Добавь видео по ссылке или открой файл с устройства.');$('#emptyAdd').hidden=!!q;}
function openAdd(item=null){editing=item;pendingFile=null;$('#addForm').reset();inspectGeneration++;text($('#inspectStatus'),'');text($('#formError'),'');text($('#fileName'),item?.local?'Для просмотра выбери файл заново':'Файл остаётся на устройстве');text($('#formHeading'),item?'Изменить видео':'Добавить в Pulse');$('#titleInput').value=item?.title||'';$('#typeInput').value=item?.type||(labels[view]?view:'film');$('#yearInput').value=item?.year||'';$('#urlInput').value=item?.url||'';$('#descriptionInput').value=item?.description||'';$('#coverInput').value=/^https?:/.test(item?.image||'')?item.image:'';$('#episodesInput').value=item?.episodes?.map(e=>e.title+' | '+e.url).join('\n')||'';updateEpisodeField();$('#addDialog').showModal();}
function updateEpisodeField(){$('#episodesField').hidden=$('#typeInput').value==='film';}
function resumeChoice(item){
 const episodes=item.episodes||[], count=episodes.length||item.episodeCount||0;
 const p=latestProgress(item);
 let ep=p&&p.ep>=0&&p.ep<Math.max(count,1)?p.ep:0;
 const done=p&&p.duration>0&&p.time>=p.duration-3;
 if(done)ep=ep+1<count?ep+1:0;
 const saved=db.progress[progressKey(item,ep)];
 const time=saved&&saved.time>0&&saved.time<saved.duration-3?saved.time:0;
 const e=episodes[ep];
 const which=count?(e?.season?'Сезон '+e.season+' · ':'')+'Серия '+(e?.number||ep+1):'';
 const label=time||ep?'Продолжить':done?'Смотреть сначала':'Начать просмотр';
 return {ep,label:[label,which,time?formatTime(time):''].filter(Boolean).join(' · '),fraction:time?time/saved.duration:0};
}
const filmNotes=new Map([
 ['человек паук паутина вселенных','Майлз Моралес попадает в мир, где за порядком следят сотни Людей-пауков. Когда ему предлагают смириться с судьбой близкого человека, Майлз решает нарушить правила.'],
 ['человек паук через вселенные','Подросток Майлз Моралес только начинает осваивать свои силы, когда в Бруклине встречает других Людей-пауков. Чтобы вернуть новых друзей домой, ему предстоит остановить Кингпина.'],
 ['бездомный бог','Малоизвестный бог Ято выполняет любые поручения за пять иен и мечтает о собственном храме. Школьница Хиёри спасает его от аварии и обнаруживает, что теперь её душа порой покидает тело.'],
 ['соник 3','Соник, Тейлз и Наклз сталкиваются с Шэдоу, загадочным ежом с тяжёлым прошлым. Чтобы остановить его, друзьям приходится обратиться за помощью к доктору Роботнику.'],
 ['зелёная миля','В тюремный блок смертников привозят Джона Коффи, огромного мужчину, который боится темноты. Надзиратель Пол Эджкомб замечает у него необычный дар и начинает сомневаться в его виновности.'],
 ['терминал','Пока Виктор Наворски летит в Нью-Йорк, в его стране происходит переворот. Паспорт теряет силу, и зал международного аэропорта становится для Виктора временным домом.']
]);
function filmMetadata(item){
 const raw=String(item.title||'').replace(/&amp;/gi,'&').replace(/&#(x[0-9a-f]+|\d+);/gi,(_,n)=>{
  const cp=parseInt(n.replace(/^x/i,''),/^x/i.test(n)?16:10);
  return cp>31&&cp<=0x10ffff?String.fromCodePoint(cp):' ';
 }).replace(/&nbsp;|&quot;|[\p{Extended_Pictographic}\uFE0F\u200D]/gu,' ').replace(/\s+/g,' ').trim();
 const year=raw.match(/(?:^|[^\d])((?:19|20)\d{2})(?!\d)/g)?.map(x=>Number(x.slice(-4))).pop();
 const main=raw.replace(/^(?:(?:официальный|русский|official|russian)\s+)*(?:трейлер|тизер|trailer|teaser)\s*[:—–-]\s*/iu,'')
 .split(/\s*[|•·]\s*|\s+\/\s+|\s*[(\[][^)\]]*(?:\d{4}|трейлер|тизер|дубляж|мультфильм|trailer|\d+k|hd)|\s+(?:(?:официальный|русский|дублированный|финальный|official|russian|final)\s+)*(?:трейлер|тизер|trailer|teaser|дубляж|полный фильм|смотреть онлайн|\d{3,4}p|[48]k|full hd|uhd|hd)(?![\p{L}\d])|\s+[—–-]\s+(?:боевик|драма|комедия|фантастика|ужасы|приключения)/iu)[0]
 .replace(/\s+((?:19|20)\d{2})\s*$/,(m,y)=>Number(y)===year&&year<=new Date().getFullYear()+3?'':m).replace(/[\s:—–-]+$/,'').trim();
 const description=String(item.description||'').split(/\n+/).filter(x=>!/(?:https?:|www\.|ozon|промокод|подписывай|розыгрыш|сертификат|скидк|прой[дт].*опрос)/iu.test(x)).join(' ').trim();
 return {...item,title:(main||raw).slice(0,160),year:item.year||((main&&raw!==String(year)&&year<=new Date().getFullYear()+3)?year:null)||null,description};
}
function filmKey(title){
 return String(title||'').toLowerCase().split(/\s*[|/]\s*|\s+—\s+|\s*\((?:19|20)\d\d\)/)[0]
 .replace(/(?:официальный|русский|трейлер|тизер|trailer|teaser|[12]\d{3}|4k|1080p)/gu,' ').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
}
function relatedTrailer(item){
 const key=filmKey(item.title);
 if(item.trailerUrl)return {title:item.title,url:item.trailerUrl};
 return key&&trailerItems.find(t=>t.url&&t.url!==item.url&&filmKey(t.title)===key&&(!item.year||!t.year||String(item.year)===String(t.year)));
}
function paintDetail(item){
 const {ep,label,fraction}=resumeChoice(item), count=item.episodes?.length||item.episodeCount;
 const img=$('#detailImage');
 img.hidden=!item.image;
 if(item.image){img.onerror=()=>img.hidden=true;img.src=item.image;}else img.removeAttribute('src');
 $('#detailEdit').hidden=$('#detailDelete').hidden=!!item.shared;
 text($('#detailTitle'),item.title);
 text($('#detailMeta'),[labels[item.type],item.year,count?count+' '+pluralEpisodes(count):item.duration?formatTime(Number(item.duration)):null].filter(Boolean).join(' · '));
 const trailer=relatedTrailer(item);
 text($('#detailDescription'),item.description||trailer?.description||filmNotes.get(filmKey(item.title))||'Описание пока не добавлено.');
 const watch=$('#detailTrailer');
 text(watch,trailer?'Трейлер':'Фрагмент · 30 с');
 watch.disabled=!trailer&&!!item.shared&&!item.fullLoaded&&!item.url;
 watch.onclick=()=>{
  const clip=trailer||item;
  playItem({...clip,shared:false,isTrailer:!!trailer,previewOnly:true,excerpt:!trailer,title:item.title+(trailer?' · Трейлер':' · Фрагмент'),url:clip.episodes?.[0]?.url||clip.url,episodes:null,versions:null});
 };
 text($('#detailCredit'),item.credit||'');
 text($('#detailSave'),isSaved(item.id)?'В списке':'Буду смотреть');
 $('#detailProgress').hidden=!fraction;$('#detailProgress').value=fraction;
 $('#detailPlay').replaceChildren(icon('play'),el('span','',label));
 const list=$('#episodeList');list.replaceChildren();
 for(const [i,e] of (item.episodes||[]).entries()){
  const button=el('button','episode',e.title||'Серия '+(i+1)),p=db.progress[progressKey(item,i)];
  if(i===ep)button.setAttribute('aria-current','true');
  button.append(el('span','',p?(p.time>=p.duration-3?'Просмотрено':formatTime(p.time)+' / '+formatTime(p.duration)):'Смотреть'));
  button.onclick=()=>{$('#detailsDialog').close();playItem(item,i);};
  list.append(button);
 }
}
async function showDetail(id){
 const item=detail=libraryItems().find(x=>x.id===id);
 if(!item)return;
 const dialog=$('#detailsDialog');
 paintDetail(item);dialog.showModal();dialog.scrollTop=0;$('#detailPlay').focus({preventScroll:true});
 if(item.shared&&!item.fullLoaded){
  try{
   const r=await fetch(catalogBase()+'/api/item?id='+encodeURIComponent(id));
   if(!r.ok)throw Error();
   const full=await r.json();
   if(detail!==item||!dialog.open)return;
   Object.assign(item,filmMetadata(full),{fullLoaded:true});paintDetail(item);
  }catch{if(detail===item&&dialog.open)toast('Не удалось загрузить подробности');}
 }
}
$('#addForm').onsubmit=e=>{e.preventDefault();try{const title=$('#titleInput').value.trim();if(!title)throw Error('Введи название.');let episodes=[];if($('#typeInput').value!=='film'&&$('#episodesInput').value.trim()){episodes=$('#episodesInput').value.trim().split('\n').filter(x=>x.trim()).map((line,i)=>{const split=line.indexOf('|');if(split<0)throw Error('Серия '+(i+1)+': укажи название | ссылку.');const name=line.slice(0,split).trim(),url=line.slice(split+1).trim();if(!name)throw Error('Добавь название серии '+(i+1)+'.');return {title:name.slice(0,160),url:parseSource(url).url};});if(episodes.length>500)throw Error('За один раз можно добавить до 500 серий.');}let url=$('#urlInput').value.trim();if(url)url=parseSource(url).url;const local=!!pendingFile||!!(editing?.local&&!url&&!episodes.length);if(!url&&!local&&!episodes.length)throw Error('Добавь ссылку, список серий или выбери файл.');if(pendingFile&&(url||episodes.length))throw Error('Выбери один источник: файл или ссылки. Очисти лишнее поле.');const item={id:editing?.id||crypto.randomUUID(),title,type:$('#typeInput').value,year:Number($('#yearInput').value)||null,description:$('#descriptionInput').value.trim(),added:editing?.added||Date.now(),url:local?undefined:url||undefined,local,episodes:episodes.length?episodes:undefined};const cover=$('#coverInput').value.trim();if(cover){const c=new URL(cover);if(!['http:','https:'].includes(c.protocol))throw Error('Нужна HTTP/HTTPS-ссылка на обложку.');item.image=c.href;}if(editing?.image&&editing.url===item.url&&!local&&!episodes.length)Object.assign(item,{image:editing.image,credit:editing.credit,source:editing.source,bundled:editing.bundled});if(pendingFile){const old=localFiles.get(item.id);if(old)URL.revokeObjectURL(old);localFiles.set(item.id,URL.createObjectURL(pendingFile));}if(editing){db.items=db.items.map(x=>x.id===item.id?item:x);for(const key of Object.keys(db.progress))if(key.startsWith(item.id+':'))delete db.progress[key];}else db.items.push(item);save();$('#addDialog').close();render();toast(editing?'Изменения сохранены':'Добавлено в видеотеку');if(pendingFile)playItem(item,0);}catch(error){text($('#formError'),error.message);}};
$('#fileInput').onchange=e=>{pendingFile=e.target.files[0]||null;text($('#fileName'),pendingFile?.name||'Файл остаётся на устройстве');if(pendingFile&&!$('#titleInput').value)$('#titleInput').value=pendingFile.name.replace(/\.[^.]+$/,'').slice(0,160);};
function formatTime(s){if(!Number.isFinite(s))return '0:00';const t=Math.floor(Math.max(0,s));return (t>=3600?Math.floor(t/3600)+':':'')+String(Math.floor(t/60)%60).padStart(t>=3600?2:1,'0')+':'+String(t%60).padStart(2,'0');}
function videoError(message){text($('#videoMessage'),message);$('#videoMessage').hidden=false;$('#centerPlay').hidden=true;}
function updateTransport(){$('#togglePlay').replaceChildren(icon($('#video').paused?'play':'pause'));$('#togglePlay').setAttribute('aria-label',$('#video').paused?'Воспроизвести':'Пауза');$('#centerPlay').hidden=!$('#video').paused||!$('#videoMessage').hidden;}
function persistProgress(){const v=$('#video');if(active&&!active.previewOnly&&!$('#customControls').hidden&&Number.isFinite(v.duration)&&v.duration>0&&v.currentTime>0){db.progress[progressKey(active,activeEpisode)]={time:v.currentTime,duration:v.duration,updated:Date.now()};save();}}
function cleanupPlayer(){audioSwitchGeneration++;audioPreparations.clear();persistProgress();const v=$('#video');v.pause();v.onloadedmetadata=null;if(hls){hls.destroy();hls=null;}v.removeAttribute('src');v.load();$('#embedContainer').replaceChildren();active=null;render();}
async function playItem(item,ep=0){if(item.shared&&!item.fullLoaded){try{const response=await fetch(catalogBase()+'/api/item?id='+encodeURIComponent(item.id));if(response.ok){const full=await response.json();Object.assign(item,filmMetadata(full),{fullLoaded:true});}}catch{}}if(item.episodes?.length&& !item.episodes[ep])ep=0;
if(!item.episodes?.length&&item.episodeCount&&!item.previewOnly){toast('Не удалось загрузить список серий');return;}
const source=item.episodes?.[ep]?.url||item.url;const local=localFiles.get(item.id);if(item.local&&!local){toast('Выбери этот файл ещё раз: браузер не хранит доступ к файлам после закрытия.');openAdd(item);return;}active=item;activeEpisode=ep;lastSaved=0;$('#videoMessage').hidden=true;$('#video').hidden=false;$('#embedContainer').hidden=true;$('#customControls').hidden=false;$('#centerPlay').hidden=false;$('#nextEpisode').hidden=!(item.episodes&&ep<item.episodes.length-1);drawEpisodeMenu();text($('#playerTitle'),item.title+(item.episodes?.[ep]?' — '+item.episodes[ep].title:''));text($('#playerKind'),'Pulse Player');text($('#playerHint'),'Пробел — пауза · ← → — 10 секунд · F — полный экран');$('#seek').value=0;text($('#currentTime'),'0:00');text($('#duration'),'0:00');nativeVariants=[];nativeMaster='';audioOptions=[];setAudioChoices([{label:'Основная',value:0}]);setQualityChoices([]);$('#speed').value='1';text($('#speedLabel'),'1×');closePlayerMenus();if(!$('#playerDialog').open)$('#playerDialog').showModal();const v=$('#video');$('#heroVideo').pause();v.autoplay=true;v.volume=Number($('#volume').value);v.playbackRate=1;let parsed=item.local?{kind:'direct',url:local}:item.bundled&&!item.episodes?{kind:'direct',url:item.bundled}:parseSource(source);if(['vk','rutube','web'].includes(parsed.kind)){

 text($('#videoMessage'),'Подключаем видео к Pulse Player…');$('#videoMessage').hidden=false;$('#centerPlay').hidden=true;
 try{const resolved=await resolveLink(parsed.url);if(active!==item||activeEpisode!==ep||!$('#playerDialog').open)return;if(!resolved.url)throw Error(resolved.error||'Источник не предоставил поток.');
  parsed={kind:resolved.kind,url:resolved.url};$('#videoMessage').hidden=true;$('#centerPlay').hidden=false;
  if(!item.previewOnly&&resolved.title&&(!item.episodes||item.episodes.length===1)){item.title=filmMetadata({title:item.title||resolved.title}).title; text($('#playerTitle'),item.title);}
  if(resolved.thumbnail)item.image=resolved.thumbnail;if(resolved.duration)item.duration=resolved.duration;save();text($('#playerHint'),'Пробел — пауза · ← → — 10 секунд · F — полный экран');
 }catch(error){if(active===item&&$('#playerDialog').open)videoError(error.message);return;}
}
const saved=db.progress[progressKey(item,ep)];v.onloadedmetadata=()=>{if(item.excerpt&&Number.isFinite(v.duration)){
 const start=Math.min(v.duration*.08,Math.max(0,v.duration-30));
 item.previewEnd=start+30;v.currentTime=start;
}else if(!item.previewOnly&&saved&&saved.time<v.duration-3)v.currentTime=saved.time;v.playbackRate=Number($('#speed').value);};if(parsed.kind==='hls'&&window.Hls?.isSupported()){if(!window.Hls?.isSupported()){videoError('Этот браузер не поддерживает HLS. Попробуй Safari или ссылку на MP4.');return;}hls=new Hls({maxBufferLength:40,maxMaxBufferLength:60,backBufferLength:20,autoStartLoad:!item.isTrailer,startLevel:item.isTrailer?-1:0,capLevelToPlayerSize:!item.isTrailer,preserveManualLevelOnError:true,abrEwmaDefaultEstimate:500000});hls.loadSource(parsed.url);hls.attachMedia(v);hls.on(Hls.Events.AUDIO_TRACKS_UPDATED,()=>setAudioChoices(hls.audioTracks.map((t,i)=>({label:t.name||t.lang||'Дорожка '+(i+1),value:i}))));hls.on(Hls.Events.AUDIO_TRACK_SWITCHED,()=>{selectedAudio=hls.audioTrack;drawAudioMenu();});hls.on(Hls.Events.MANIFEST_PARSED,(_,data)=>{setQualityChoices(data.levels.map((level,i)=>({label:level.height?level.height+'p':Math.round(level.bitrate/1000)+' kbps',value:i})));if(item.isTrailer){selectQuality(hls.startLevel=bestTrailerLevel(data.levels));hls.startLoad();}v.play().catch(()=>updateTransport());});hls.on(Hls.Events.ERROR,(_,data)=>{if(data.fatal)videoError('HLS-поток недоступен. Проверь ссылку и разрешение CORS на сервере видео.');});}else{v.src=item.isTrailer&&parsed.kind==='hls'?nativeTrailerUrl(parsed.url):parsed.url;v.play().catch(()=>updateTransport());if(parsed.kind==='hls'){nativeMaster=parsed.url;loadNativeQualities(parsed.url,item);}}updateTransport();}
const video=$('#video');
async function togglePlay(){if(video.paused){try{await video.play();}catch(e){videoError('Не удалось запустить видео. Проверь ссылку и поддержку формата в браузере.');}}else video.pause();}
video.addEventListener('play',()=>{$('#videoMessage').hidden=true;updateTransport();});video.addEventListener('pause',updateTransport);video.addEventListener('timeupdate',()=>{if(active?.excerpt&&video.currentTime>=active.previewEnd){$('#closePlayer').click();return;}text($('#currentTime'),formatTime(video.currentTime));text($('#duration'),formatTime(video.duration));paintSeek();if(Date.now()-lastSaved>5000){lastSaved=Date.now();persistProgress();}});video.addEventListener('loadedmetadata',()=>text($('#duration'),formatTime(video.duration)));video.addEventListener('error',()=>{if(active&&!$('#customControls').hidden&&video.getAttribute('src'))videoError('Видео не загрузилось. Проверь прямую ссылку: сервер может запрещать внешний просмотр, требовать вход или использовать неподдерживаемый формат.');});video.addEventListener('ended',()=>{if(active?.previewOnly){$('#closePlayer').click();return;}persistProgress();updateTransport();if(!$('#nextEpisode').hidden)$('#nextEpisode').click();});
$('#togglePlay').onclick=togglePlay;$('#centerPlay').onclick=togglePlay;video.onclick=togglePlay;$('#seek').oninput=()=>{if(!dragging)return commitSeek();paintSeek();showStamp(seekBar.value/seekBar.max);};$('#rewind').onclick=()=>video.currentTime=Math.max(0,video.currentTime-10);$('#forward').onclick=()=>{if(Number.isFinite(video.duration))video.currentTime=Math.min(video.duration,video.currentTime+10);};$('#volume').oninput=e=>{video.volume=Number(e.target.value);video.muted=video.volume===0;};$('#mute').onclick=()=>video.muted=!video.muted;video.onvolumechange=()=>{$('#mute').replaceChildren(icon(video.muted?'muted':'volume'));$('#mute').setAttribute('aria-label',video.muted?'Включить звук':'Выключить звук');};$('#speed').onchange=e=>{video.playbackRate=Number(e.target.value);text($('#speedLabel'),e.target.selectedOptions[0].textContent);};$('#quality').onchange=e=>selectQuality(Number(e.target.value));
async function fullscreen(){
 try{
  if(document.fullscreenElement){await document.exitFullscreen();return;}
  if(video.webkitDisplayingFullscreen&&video.webkitExitFullscreen){video.webkitExitFullscreen();return;}
  const shell=$('#playerShell');
  if(shell.requestFullscreen&&document.fullscreenEnabled){await shell.requestFullscreen();return;}
  if(video.webkitEnterFullscreen){video.webkitEnterFullscreen();return;}
  $('#playerDialog').classList.toggle('expanded-player');updateFullscreenState();
 }catch(error){if(video.webkitEnterFullscreen){try{video.webkitEnterFullscreen();return;}catch{}}$('#playerDialog').classList.toggle('expanded-player');updateFullscreenState();}
}
$('#fullscreen').onclick=fullscreen;$('#pip').onclick=async()=>{try{if(document.pictureInPictureElement)await document.exitPictureInPicture();else if(video.requestPictureInPicture)await video.requestPictureInPicture();else toast('Режим «Картинка в картинке» недоступен.');}catch(e){toast('Сначала запусти видео.');}};
$('#closePlayer').onclick=async()=>{if(document.fullscreenElement)try{await document.exitFullscreen();}catch{}$('#playerDialog').classList.remove('expanded-player');$('#playerDialog').close();};$('#playerDialog').addEventListener('close',cleanupPlayer);$('#nextEpisode').onclick=()=>{const item=active,ep=activeEpisode+1;cleanupPlayer();playItem(item,ep);};
document.addEventListener('keydown',e=>{
 if(!$('#playerDialog').open||$('#customControls').hidden||e.ctrlKey||e.metaKey||e.altKey||e.defaultPrevented)return;
 if(e.target.isContentEditable||e.target.matches('textarea,select,input:not([type=range])'))return;
 const actions={Space:togglePlay,ArrowLeft:()=>$('#rewind').click(),ArrowRight:()=>$('#forward').click(),KeyM:()=>$('#mute').click(),KeyF:fullscreen};
 if(!Object.hasOwn(actions,e.code))return;
 e.preventDefault();wakeControls();
 if(!e.repeat||e.code.startsWith('Arrow'))actions[e.code]();
});
const seekBar=$('#seek'),preview=$('#seekPreview');
let dragging=false;
function paintSeek(){
 const d=video.duration,valid=Number.isFinite(d)&&d>0;
 seekBar.disabled=!valid;
 if(!dragging)seekBar.value=valid?video.currentTime/d*seekBar.max:0;
 const ratio=seekBar.value/seekBar.max;
 let buffered=0;
 if(valid)for(let i=0;i<video.buffered.length;i++){
  if(video.buffered.start(i)<=video.currentTime&&video.buffered.end(i)>=video.currentTime)buffered=video.buffered.end(i)/d;
 }
 seekBar.style.setProperty('--played',ratio*100+'%');
 seekBar.style.setProperty('--loaded',buffered*100+'%');
 const stamp=formatTime(ratio*d);
 seekBar.setAttribute('aria-valuetext',stamp+' из '+formatTime(d));
 if(dragging)text($('#currentTime'),stamp);
}
function showStamp(ratio){
 if(!Number.isFinite(video.duration))return;
 ratio=Math.min(1,Math.max(0,ratio));
 preview.hidden=false;preview.style.left='clamp(34px,'+ratio*100+'%,100% - 34px)';
 text(preview,formatTime(ratio*video.duration));
}
seekBar.onpointerdown=e=>{dragging=true;seekBar.setPointerCapture(e.pointerId);};
seekBar.onpointermove=e=>{const box=seekBar.getBoundingClientRect();showStamp((e.clientX-box.left)/box.width);};
seekBar.onpointerleave=()=>{if(!dragging)preview.hidden=true;};
function commitSeek(){
 if(Number.isFinite(video.duration))video.currentTime=seekBar.value/seekBar.max*video.duration;
 dragging=false;preview.hidden=true;paintSeek();wakeControls();
}
seekBar.onpointerup=()=>{if(dragging)commitSeek();};
seekBar.onpointercancel=()=>{dragging=false;preview.hidden=true;paintSeek();};
seekBar.onchange=()=>{if(dragging)commitSeek();};
for(const name of ['durationchange','progress','emptied'])video.addEventListener(name,paintSeek);
$$('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());$$('[data-view]').forEach(b=>b.onclick=()=>setView(b.dataset.view));$$('[data-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;render();});$('.brand').onclick=e=>{e.preventDefault();setView('home');};$('#search').oninput=render;$('#sort').onchange=render;$('#add').onclick=()=>openAdd();$('#emptyAdd').onclick=()=>openAdd();$('#quickLink').onclick=$('#bannerLink').onclick=()=>{openAdd();$('#urlInput').focus();};$('#typeInput').onchange=updateEpisodeField;$('#heroPlay').onclick=()=>{if(heroItem)playItem(heroItem);};$('#heroSave').onclick=()=>{if(heroItem)toggleSave(heroItem.id);};$('#detailPlay').onclick=()=>{const item=detail,ep=resumeChoice(item).ep;$('#detailsDialog').close();playItem(item,ep);};$('#detailSave').onclick=()=>toggleSave(detail.id);$('#detailEdit').onclick=()=>{const item=detail;$('#detailsDialog').close();openAdd(item);};$('#detailDelete').onclick=()=>{if(!confirm('Удалить «'+detail.title+'» из видеотеки?'))return;const id=detail.id;db.items=db.items.filter(x=>x.id!==id);db.favorites=db.favorites.filter(x=>x!==id);for(const k of Object.keys(db.progress))if(k.startsWith(id+':'))delete db.progress[k];if(localFiles.has(id)){URL.revokeObjectURL(localFiles.get(id));localFiles.delete(id);}save();$('#detailsDialog').close();render();toast('Удалено из видеотеки');};$('#openSettings').onclick=()=>$('#settingsDialog').showModal();
// Mobile settings entry remains reachable through the footer.
const settingsLink=el('button','outline','Настройки');settingsLink.style.marginTop='12px';settingsLink.onclick=()=>$('#settingsDialog').showModal();$('footer').append(settingsLink);
$('#exportLibrary').onclick=()=>{const data=JSON.stringify({...db,items:libraryItems(),version:1},null,2),url=URL.createObjectURL(new Blob([data],{type:'application/json'}));const a=el('a');a.href=url;a.download='pulse-films-collection.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('Коллекция экспортирована');};$('#importLibrary').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{if(file.size>5e6)throw Error('Файл слишком большой. Максимум — 5 МБ.');const imported=validateDB(JSON.parse(await file.text()));if(!confirm('Заменить текущую коллекцию? Для сохранения текущей сначала сделай экспорт.'))return;db=imported;save();render();toast('Коллекция импортирована');}catch(err){toast('Импорт не выполнен: '+err.message);}finally{e.target.value='';}};
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;$('#installButton').hidden=false;});$('#installButton').onclick=async()=>{if(installPrompt){await installPrompt.prompt();installPrompt=null;$('#installButton').hidden=true;}};window.addEventListener('pagehide',persistProgress);document.addEventListener('visibilitychange',()=>{if(document.hidden)persistProgress();});if('serviceWorker'in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(()=>{});render();if(!storageAvailable)toast('Не удалось прочитать сохранённую коллекцию. Проверь настройки хранилища браузера.');

function renderResume(){
 const show=view==='home'&&!$('#search').value.trim();
 const watching=libraryItems().map(item=>({item,p:latestProgress(item)})).filter(x=>x.p&&x.p.time<x.p.duration-2).sort((a,b)=>b.p.updated-a.p.updated).slice(0,6);
 $('#resumeSection').hidden=!show||!watching.length;
 $('#resumeGrid').replaceChildren();
 for(const {item,p} of watching){
  const b=el('button','resume-card');b.setAttribute('aria-label','Продолжить '+item.title);
  const art=el('div','resume-art');if(item.image){const img=el('img');img.src=item.image;img.alt='';art.append(img);}art.append(icon('play'));
  const bar=el('div','progress-track'),fill=el('span');fill.style.width=Math.min(100,p.time/p.duration*100)+'%';bar.append(fill);art.append(bar);
  b.append(art,el('span','resume-title',item.title),el('span','resume-time',formatTime(p.time)+' из '+formatTime(p.duration)));b.onclick=()=>showDetail(item.id);$('#resumeGrid').append(b);
 }
}
$('#showHistory').onclick=()=>setView('history');
$('#searchToggle').onclick=()=>{$('.search-bar').hidden=!$('.search-bar').hidden;if(!$('.search-bar').hidden)$('#search').focus();};
$('#closeSearch').onclick=()=>{$('.search-bar').hidden=true;$('#search').value='';render();};

function resolverBase(){try{const configured=localStorage.getItem('pulse-resolver-endpoint')||'';if(configured){const u=new URL(configured);if(u.protocol!=='https:'&&!(u.protocol==='http:'&&['127.0.0.1','localhost'].includes(u.hostname)))throw Error('Для внешнего сервера нужен HTTPS.');return u.href.replace(/\/$/,'');}}catch(e){if(e.message.includes('HTTPS'))throw e;}return '';}
async function fetchResolvedLink(url){
 const base=resolverBase();const endpoint=base+'/api/resolve';const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),75000);
 try{const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url}),signal:controller.signal});let data;try{data=await response.json();}catch{throw Error('Сервер разбора недоступен. Запусти Pulse Bridge или используй опубликованный сайт.');}
 if(!response.ok)throw Error(data.error||'Не удалось разобрать ссылку.');if(data.url)data.url=new URL(data.url,base||location.origin).href;
 if(data.thumbnail){const thumb=new URL(data.thumbnail);if(!['http:','https:'].includes(thumb.protocol))delete data.thumbnail;}
 return data;
 }catch(e){if(e.name==='AbortError')throw Error('Источник слишком долго отвечает. Попробуй ещё раз или запусти Pulse Bridge.');throw e;}finally{clearTimeout(timeout);}
}
async function inspectLink(){const raw=$('#urlInput').value.trim();if(!raw)return;const generation=++inspectGeneration;$('#inspectLink').disabled=true;text($('#inspectStatus'),'Ищем название и обложку…');
 try{parseSource(raw);const data=await resolveLink(raw);if(generation!==inspectGeneration||!$('#addDialog').open)return;Object.assign(data,filmMetadata(data));if(data.title)$('#titleInput').value=data.title;if(data.thumbnail)$('#coverInput').value=data.thumbnail;if(data.description&&!$('#descriptionInput').value)$('#descriptionInput').value=data.description.slice(0,1500);const year=data.year||data.title?.match(/\b((?:19|20)\d{2})\b/)?.[1];if(year&&!$('#yearInput').value)$('#yearInput').value=year;text($('#inspectStatus'),data.metadataOnly?'Метаданные найдены. Для потока нужен Pulse Bridge.':'Название и обложка получены');text($('#formError'),'');
 }catch(e){if(generation===inspectGeneration)text($('#inspectStatus'),e.message);}finally{$('#inspectLink').disabled=false;}
}
$('#inspectLink').onclick=inspectLink;$('#urlInput').addEventListener('change',inspectLink);
try{$('#resolverEndpoint').value=localStorage.getItem('pulse-resolver-endpoint')||'';}catch{}
$('#saveResolver').onclick=()=>{try{const value=$('#resolverEndpoint').value.trim();if(value){const u=new URL(value);if(u.protocol!=='https:'&&!(u.protocol==='http:'&&['127.0.0.1','localhost'].includes(u.hostname)))throw Error('Используй HTTPS-адрес сервера.');}localStorage.setItem('pulse-resolver-endpoint',value.replace(/\/$/,''));toast('Сервер разбора сохранён');}catch(e){toast(e.message);}};

function resolveLink(url){const key=resolverBase()+'|'+url;const cached=resolutionCache.get(key);if(cached&&cached.expires>Date.now())return cached.promise;const promise=fetchResolvedLink(url).catch(e=>{resolutionCache.delete(key);throw e;});resolutionCache.set(key,{promise,expires:Date.now()+5*60000});return promise;}
function warmup(item){if(item.local||item.bundled)return;const url=item.episodes?.[latestProgress(item)?.ep||0]?.url||item.url;if(!url)return;const kind=parseSource(url).kind;if(['vk','rutube','web'].includes(kind))resolveLink(url).catch(()=>{});}
function closePlayerMenus(){$('#episodeMenu').hidden=true;$('#episodeButton').setAttribute('aria-expanded','false');$('#audioMenu').hidden=true;$('#audioButton').setAttribute('aria-expanded','false');$('#qualityMenu').hidden=true;$('#speedMenu').hidden=true;$('#qualityButton').setAttribute('aria-expanded','false');$('#speedButton').setAttribute('aria-expanded','false');}
function setQualityChoices(choices){$('#quality').replaceChildren(new Option(choices.length?'Авто':'Оригинал','-1'));for(const c of choices)$('#quality').append(new Option(c.label,String(c.value)));$('#quality').disabled=!choices.length;$('#qualityButton').disabled=!choices.length;text($('#qualityLabel'),choices.length?'Авто':'HD');drawQualityMenu();}
function drawQualityMenu(){const menu=$('#qualityMenu');menu.replaceChildren(el('div','menu-title','Качество'));for(const o of $('#quality').options){const b=el('button','menu-option',o.textContent);b.setAttribute('role','menuitemradio');b.setAttribute('aria-checked',String(o.selected));b.onclick=()=>{selectQuality(Number(o.value));closePlayerMenus();};menu.append(b);}}
async function loadNativeQualities(url,item){try{const response=await fetch(url);if(!response.ok)return;const content=await response.text();if(active!==item||nativeMaster!==url)return;const lines=content.split(/\r?\n/);const variants=[];for(let i=0;i<lines.length;i++){if(!lines[i].startsWith('#EXT-X-STREAM-INF:'))continue;const height=Number(lines[i].match(/RESOLUTION=\d+x(\d+)/)?.[1]);let j=i+1;while(j<lines.length&&(!lines[j].trim()||lines[j].startsWith('#')))j++;if(height&&lines[j])variants.push({height,url:new URL(lines[j].trim(),new URL(url,location.href)).href});}nativeVariants=[...new Map(variants.map(v=>[v.height,v])).values()].sort((a,b)=>b.height-a.height);setQualityChoices(nativeVariants.map((v,i)=>({label:v.height+'p',value:i})));if(item.isTrailer&&nativeVariants.length)selectQuality(0);}catch{}}
function selectQuality(value){$('#quality').value=String(value);text($('#qualityLabel'),$('#quality').selectedOptions[0]?.textContent||'Авто');drawQualityMenu();if(hls){hls.capLevelToPlayerSize=value===-1;hls.nextLevel=value;return;}if(!nativeMaster)return;let url=value===-1?nativeMaster:nativeVariants[value]?.url;if(value!==-1&&url&&new URL(nativeMaster,location.href).pathname==='/api/stream'){const selected=new URL(nativeMaster,location.href);selected.searchParams.set('quality',String(nativeVariants[value].height));url=selected.href;}if(!url)return;const current=video.currentTime,wasPlaying=!video.paused,speed=video.playbackRate;video.onloadedmetadata=()=>{video.currentTime=Math.min(current,Number.isFinite(video.duration)?video.duration:current);video.playbackRate=speed;if(wasPlaying)video.play().catch(()=>updateTransport());};video.src=url;video.load();if(wasPlaying)video.play().catch(()=>updateTransport());}
$('#qualityButton').onclick=()=>{const show=$('#qualityMenu').hidden;closePlayerMenus();drawQualityMenu();$('#qualityMenu').hidden=!show;$('#qualityButton').setAttribute('aria-expanded',String(show));};
$('#speedButton').onclick=()=>{const show=$('#speedMenu').hidden;closePlayerMenus();$('#speedMenu').replaceChildren(el('div','menu-title','Скорость'));for(const o of $('#speed').options){const b=el('button','menu-option',o.textContent);b.setAttribute('role','menuitemradio');b.setAttribute('aria-checked',String(o.selected));b.onclick=()=>{$('#speed').value=o.value;video.playbackRate=Number(o.value);text($('#speedLabel'),o.textContent);closePlayerMenus();};$('#speedMenu').append(b);}$('#speedMenu').hidden=!show;$('#speedButton').setAttribute('aria-expanded',String(show));};
document.addEventListener('click',e=>{if(!e.target.closest('.player-setting'))closePlayerMenus();});
document.addEventListener('fullscreenchange',updateFullscreenState);
const heroVideo=$('#heroVideo');
function canAnimateHero(){return !matchMedia('(prefers-reduced-motion: reduce)').matches&&!navigator.connection?.saveData&&!document.hidden&&!$('#playerDialog').open&&!$('#hero').hidden;}
let heroPaused=false,heroRetries=0,heroTimer;
function retryHero(){
 const item=heroItem;
 if(!item||item.url!==currentHeroUrl||heroPaused||heroRetries>=2)return;
 clearTimeout(heroTimer);
 heroTimer=setTimeout(()=>{
  if(heroItem?.url!==item.url||heroPaused||!canAnimateHero())return;
  heroRetries++;resolutionCache.delete(resolverBase()+'|'+item.url);
  currentHeroUrl='';applyFeatured(item,true);
 },3000*(heroRetries+1));
}
function bestTrailerLevel(levels){
 return levels.reduce((best,l,i)=>l.height>levels[best].height||(l.height===levels[best].height&&l.bitrate>levels[best].bitrate)?i:best,0);
}
function nativeTrailerUrl(url){
 const u=new URL(url,location.href);
 if(u.pathname==='/api/stream')u.searchParams.set('quality','best');
 return u.href;
}
function startHero(){
 if(canAnimateHero()&&!heroPaused){
  if(heroVideo.src||heroHls)heroVideo.play().catch(e=>{if(e.name!=='AbortError'&&e.name!=='NotAllowedError')retryHero();});
 }else heroVideo.pause();
}
heroVideo.muted=true;startHero();heroVideo.addEventListener('timeupdate',()=>{if(heroVideo.currentTime>45)heroVideo.currentTime=0;});
$('#heroMute').onclick=()=>{heroVideo.muted=!heroVideo.muted;$('#heroMute').replaceChildren(icon(heroVideo.muted?'muted':'volume'));$('#heroMute').setAttribute('aria-label',heroVideo.muted?'Включить звук трейлера':'Выключить звук трейлера');};
$('#heroPause').onclick=()=>{heroPaused=!heroVideo.paused;
 if(heroPaused){clearTimeout(heroTimer);heroVideo.pause();return;}
 if(!heroVideo.src||heroVideo.error){heroRetries=0;currentHeroUrl='';applyFeatured(heroItem,true);return;}
 heroVideo.play().catch(()=>retryHero());};
heroVideo.addEventListener('play',()=>{$('#heroPause').replaceChildren(icon('pause'));$('#heroPause').setAttribute('aria-label','Приостановить трейлер');});heroVideo.addEventListener('pause',()=>{$('#heroPause').replaceChildren(icon('play'));$('#heroPause').setAttribute('aria-label','Смотреть трейлер');});
document.addEventListener('visibilitychange',startHero);$('#playerDialog').addEventListener('close',startHero);

let controlsTimer;
function updateFullscreenState(){const isFull=!!document.fullscreenElement||$('#playerDialog').classList.contains('expanded-player');$('#playerShell').classList.toggle('cinema-mode',isFull);$('#fullscreen').replaceChildren(icon(isFull?'exit-fullscreen':'fullscreen'));$('#fullscreen').setAttribute('aria-label',isFull?'Выйти из полного экрана':'На весь экран');wakeControls();}
function wakeControls(){const shell=$('#playerShell');shell.classList.remove('controls-idle');clearTimeout(controlsTimer);if(!video.paused&&$('#playerDialog').open)controlsTimer=setTimeout(()=>{if(!dragging&&!video.paused&&$('#qualityMenu').hidden&&$('#speedMenu').hidden&&$('#audioMenu').hidden&&$('#episodeMenu').hidden)shell.classList.add('controls-idle');},2600);}
$('#playerShell').addEventListener('pointermove',wakeControls);$('#playerShell').addEventListener('pointerdown',wakeControls);$('#playerShell').addEventListener('keydown',wakeControls);video.addEventListener('play',wakeControls);video.addEventListener('pause',wakeControls);
video.onclick=e=>{if(e.pointerType==='touch'&&$('#playerShell').classList.contains('controls-idle')){wakeControls();return;}togglePlay();};
$('#playerDialog').addEventListener('close',()=>{clearTimeout(controlsTimer);$('#playerShell').classList.remove('controls-idle','cinema-mode');$('#playerDialog').classList.remove('expanded-player');});

function drawTrailers(){const list=trailerItems.filter(x=>!retiredDemoIds.has(x.id));$('#trailerSection').hidden=!list.length;const seen=new Set();$('#trailerGrid').replaceChildren();for(const item of list){if(seen.has(item.url))continue;seen.add(item.url);const card=el('button','home-trailer-card');const art=el('div','home-trailer-art');if(item.image){const img=el('img');img.src=item.image;img.alt='';img.loading='lazy';art.append(img);}art.append(icon('play'));card.append(art,el('strong','',item.title.replace(' · трейлер','')),el('small','',item.year?String(item.year):'Трейлер'));card.setAttribute('aria-label','Смотреть трейлер: '+item.title);card.onclick=()=>playItem(item);$('#trailerGrid').append(card);}}
let currentHeroUrl='';
async function applyFeatured(item,preview=true){if(!item){heroItem=null;currentHeroUrl='';heroVideo.pause();heroVideo.removeAttribute('src');$('#hero').hidden=true;return;}$('#hero').hidden=view!=='home';$('.hero-preview-controls').hidden=!preview;$('#heroPlay').lastChild.textContent=preview?'Смотреть трейлер':'Смотреть';if(item.url===currentHeroUrl){heroItem=item;text($('#hero p'),item.description||'');$('#hero p').hidden=!item.description;return;}if(currentHeroUrl){heroRetries=0;heroPaused=false;}clearTimeout(heroTimer);currentHeroUrl=item.url;heroItem=item;$('#hero').classList.add('custom-feature');text($('#hero h1'),item.title.replace(/\s*\([^)]*(?:трейлер|trailer)[^)]*\)/gi,'').trim());text($('#hero p'),item.description||'');$('#hero p').hidden=!item.description;$('.film-facts').replaceChildren(el('span','match',preview?'Трейлер':labels[item.type]||'Фильм'),...(item.year?[el('span','',String(item.year))]:[]));text($('.hero-caption'),'');if(!item.image){$('#heroImage').hidden=true;$('#heroImage').removeAttribute('src');heroVideo.removeAttribute('poster');}if(item.image){$('#heroImage').src=item.image;$('#heroImage').hidden=false;heroVideo.poster=item.image;}$('#heroImage').alt=item.title;if(!preview){heroVideo.pause();heroVideo.removeAttribute('src');$('#hero').classList.remove('is-playing');return;}try{const parsed=parseSource(item.url);const resolved=['vk','rutube','web'].includes(parsed.kind)?await resolveLink(item.url):parsed;if(currentHeroUrl!==item.url)return;if(!resolved.url)throw Error('Trailer unavailable');$('#hero').classList.remove('is-playing');if(heroHls){heroHls.destroy();heroHls=null;}if(resolved.kind==='hls'&&window.Hls?.isSupported()){heroHls=new Hls({autoStartLoad:false,maxBufferLength:12,maxMaxBufferLength:25,capLevelToPlayerSize:false,preserveManualLevelOnError:true});heroHls.on(Hls.Events.ERROR,(_,data)=>{if(data.fatal)retryHero();});heroHls.loadSource(resolved.url);heroHls.attachMedia(heroVideo);heroHls.on(Hls.Events.MANIFEST_PARSED,(_,d)=>{heroHls.startLevel=heroHls.loadLevel=bestTrailerLevel(d.levels);heroHls.startLoad();startHero();});}else{heroVideo.src=resolved.kind==='hls'?nativeTrailerUrl(resolved.url):resolved.url;startHero();}}catch{if(currentHeroUrl===item.url){heroVideo.pause();retryHero();}}}
async function publicShelf(path){
 const key='pulse-public-v1'+path;
 try{
  const response=await fetch(catalogBase()+path,{signal:AbortSignal.timeout?.(12000)});
  if(!response.ok)throw Error();
  const data=await response.json();
  if(!Array.isArray(data.items))throw Error();
  try{localStorage.setItem(key,JSON.stringify(data));}catch{}
  return data;
 }catch{
  try{return JSON.parse(localStorage.getItem(key));}catch{return null;}
 }
}
async function refreshShared(){if(document.hidden)return;try{const [catalog,trailers]=await Promise.all([publicShelf('/api/catalog'),publicShelf('/api/trailers')]);if(catalog?.items){removedCatalog=catalog.removed||[];sharedItems=catalog.items.map(x=>({...filmMetadata(x),shared:true}));render();}if(trailers?.items){trailerItems=trailers.items.map(t=>t.url?.includes('afcf1fa8d0cfda44cde3cc397fd08f80')?{...t,url:'https://rutube.ru/video/4b350db18b633501bcf0626c6aae46c3/',image:'https://pic.rtbcdn.ru/video/2026-06-01/41/33/41337b810a20f8bb0bad835bc68c89ed.jpg'}:t).map(t=>({...filmMetadata(t),isTrailer:true}));featuredId=trailers.featured;drawTrailers();const featured=trailerItems.find(x=>x.id===featuredId)||trailerItems[0];applyFeatured(featured||sharedItems[0]||null,!!featured);}}catch{}}
async function loadTelegramStatus(){try{const r=await fetch(catalogBase()+'/api/telegram/status');if(!r.ok)return;const d=await r.json();text($('#telegramStatus'),d.paired?'Бот подключён. Отправляй ссылки и управляй трейлерами через меню.':'Подключи свой Telegram, затем отправляй боту ссылки на фильмы и трейлеры.');if(d.pairUrl)$('#telegramOpen').href=d.pairUrl;else if(d.username)$('#telegramOpen').href='https://t.me/'+d.username;}catch{}}
$('#openSettings').addEventListener('click',loadTelegramStatus);$$('[data-category]').forEach(b=>b.onclick=()=>{setView(b.dataset.category);window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});});
heroVideo.addEventListener('playing',()=>{clearTimeout(heroTimer);heroRetries=0;$('#hero').classList.add('is-playing');});heroVideo.addEventListener('error',()=>$('#hero').classList.remove('is-playing'));
drawTrailers();refreshShared();setInterval(()=>{if(!$('#playerDialog').open)refreshShared();},20000);
if(location.hash==='#telegram'){$('#settingsDialog').showModal();loadTelegramStatus();}

let audioOptions=[],selectedAudio=0;
function setAudioChoices(choices){audioOptions=choices.length?choices:[{label:'Основная',value:0}];selectedAudio=hls?hls.audioTrack:Math.max(0,selectedAudio);drawAudioMenu();}
function drawAudioMenu(){const menu=$('#audioMenu');menu.replaceChildren(el('div','menu-title','Звуковая дорожка'));for(const option of audioOptions){const b=el('button','menu-option',option.label);b.setAttribute('role','menuitemradio');b.setAttribute('aria-checked',String(option.value===selectedAudio));b.onpointerenter=()=>prepareAudio(option.value).catch(()=>{});b.onfocus=()=>prepareAudio(option.value).catch(()=>{});b.onclick=async()=>{const player=hls;const generation=++audioSwitchGeneration;closePlayerMenus();if(player&&player.audioTrack!==option.value){await prepareAudio(option.value).catch(()=>{});if(hls!==player||generation!==audioSwitchGeneration)return;player.audioTrack=option.value;}else if(video.audioTracks)for(let i=0;i<video.audioTracks.length;i++)video.audioTracks[i].enabled=i===option.value;selectedAudio=option.value;drawAudioMenu();};menu.append(b);}if(active?.versions?.length){menu.append(el('div','menu-title','Другие озвучки и версии'));for(const version of active.versions){const b=el('button','menu-option',version.title+(version.quality?' · '+version.quality+'p':''));b.setAttribute('role','menuitem');b.onclick=()=>{const versions=active.versions.some(x=>x.url===active.url)?active.versions:[{title:active.title,url:active.url,quality:active.qualities?.[0],audioTracks:active.audioTracks},...active.versions];const item={...active,url:version.url,episodes:undefined,shared:false,versions};const ep=activeEpisode;cleanupPlayer();playItem(item,ep);closePlayerMenus();};menu.append(b);}}}
function nativeAudioTracks(){if(hls)return;const tracks=video.audioTracks;if(tracks?.length){setAudioChoices([...Array(tracks.length)].map((_,i)=>({label:tracks[i].label||tracks[i].language||'Дорожка '+(i+1),value:i})));for(let i=0;i<tracks.length;i++)if(tracks[i].enabled)selectedAudio=i;}else setAudioChoices([{label:'Основная',value:0}]);}
video.addEventListener('loadedmetadata',()=>{if(active&&Number.isFinite(video.duration)){active.duration=video.duration;save();}nativeAudioTracks();});if(video.audioTracks){video.audioTracks.addEventListener('addtrack',nativeAudioTracks);video.audioTracks.addEventListener('change',nativeAudioTracks);}
$('#audioButton').onclick=()=>{const show=$('#audioMenu').hidden;closePlayerMenus();drawAudioMenu();$('#audioMenu').hidden=!show;$('#audioButton').setAttribute('aria-expanded',String(show));};

function catalogBase(){return ['127.0.0.1','localhost'].includes(location.hostname)?'https://pulse-films-mb-20261207.desyatnichenkoiosyf2.chatgpt.site':'';}

function drawEpisodeMenu(){const item=active,eps=item?.episodes||[];$('#episodeSetting').hidden=!eps.length;$('#playerShell').classList.toggle('is-series',!!eps.length);$('#nextEpisodeControl').hidden=!eps.length||activeEpisode>=eps.length-1;const menu=$('#episodeMenu');menu.replaceChildren(el('div','menu-title',item?.title||'Серии'));for(const [i,episode]of eps.entries()){const b=el('button','menu-option',episode.title);b.setAttribute('role','menuitemradio');b.setAttribute('aria-checked',String(i===activeEpisode));b.onclick=()=>{const current=active;cleanupPlayer();playItem(current,i);closePlayerMenus();};menu.append(b);}}
$('#episodeButton').onclick=()=>{const show=$('#episodeMenu').hidden;closePlayerMenus();drawEpisodeMenu();$('#episodeMenu').hidden=!show;$('#episodeButton').setAttribute('aria-expanded',String(show));};$('#nextEpisodeControl').onclick=()=>$('#nextEpisode').click();

// Prepare the selected audio fragment while the existing track keeps playing.
let audioSwitchGeneration=0;
const audioPreparations=new Map();
function prepareAudio(index){
 const player=hls,track=player?.audioTracks[index];
 if(!track?.url||index===player.audioTrack)return Promise.resolve();
 const position=video.currentTime,key=track.url+'|'+Math.floor(position/6);
 if(audioPreparations.has(key))return audioPreparations.get(key);
 const promise=(async()=>{
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),9000);
  try{
   const response=await fetch(track.url,{signal:controller.signal});if(!response.ok)return;
   const lines=(await response.text()).split(/\r?\n/);let at=0,length=0;const segments=[],extras=[];
   for(const line of lines){
    if(line.startsWith('#EXT-X-MAP:')){const uri=line.match(/URI="([^"]+)"/)?.[1];if(uri)extras.push(new URL(uri,track.url).href);}
    if(line.startsWith('#EXTINF:'))length=parseFloat(line.slice(8))||0;
    if(line&&!line.startsWith('#')){if(at+length>=position&&at<=position+12)segments.push(new URL(line.trim(),track.url).href);at+=length;}
   }
   await Promise.all([...extras,...segments.slice(0,3)].map(async url=>{const r=await fetch(url,{signal:controller.signal});if(r.ok)await r.arrayBuffer();}));
  }finally{clearTimeout(timer);}
 })();audioPreparations.set(key,promise);
 if(audioPreparations.size>12)audioPreparations.delete(audioPreparations.keys().next().value);
 return promise;
}
