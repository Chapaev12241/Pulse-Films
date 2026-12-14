'use strict';
let pulseAccount=null,accountMode='login',accountTimer,accountLoading=false,accountChallenge=null;
const accountDialog=document.createElement('dialog');accountDialog.id='accountDialog';accountDialog.innerHTML=`<div class="dialog-head"><h2>Аккаунт Pulse</h2><button class="icon" type="button" aria-label="Закрыть аккаунт">×</button></div><div id="accountGuest"><p class="muted">Один аккаунт для музыки и кино. Войди с email и паролем Pulse Music.</p><form id="pulseLogin"><label id="accountNameRow" hidden>Имя<input id="accountName" maxlength="80" autocomplete="name"></label><label>Email<input id="accountEmail" type="email" autocomplete="username" required></label><label>Пароль<input id="accountPassword" type="password" minlength="8" maxlength="200" autocomplete="current-password" required></label><label id="accountCodeRow" hidden>Код из письма<input id="accountCode" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6"></label><p id="accountError" role="alert" class="error"></p><button class="primary full" id="accountSubmit">Войти</button></form><button class="outline full" id="accountReset" type="button" style="margin-top:12px">Забыли пароль?</button><button class="outline full" id="accountMode" style="margin-top:12px">Создать аккаунт Pulse</button></div><div id="accountMember" hidden><div class="account-summary"><div id="accountAvatar" class="profile"></div><div><h3 id="accountDisplay"></h3><p class="muted" id="accountMail"></p></div></div><form id="pulseProfile"><label>Имя<input id="profileName" maxlength="80" required></label><label>О себе<textarea id="profileBio" maxlength="300"></textarea></label><div class="form-row"><label>Цвет<input id="profileColor" type="color"></label><label>Символ<input id="profileEmoji" maxlength="8"></label></div><label class="file-button outline">Изменить фото<input id="accountPhoto" type="file" accept="image/jpeg,image/png,image/webp" hidden></label><p class="muted">Имя и фото обновятся также в Pulse Music.</p><button class="primary full">Сохранить профиль</button></form><p id="accountStatus" role="status" class="muted"></p><button id="accountLogout" class="outline full">Выйти</button></div>`;
document.body.append(accountDialog);accountDialog.querySelector('[aria-label="Закрыть аккаунт"]').onclick=()=>accountDialog.close();
const accountButton=document.createElement('button');accountButton.className='profile';accountButton.id='accountOpen';accountButton.textContent='Войти';accountButton.setAttribute('aria-label','Аккаунт Pulse');$('#openSettings').before(accountButton);$('#openSettings').textContent='⚙';
async function accountApi(path,options={}){const response=await fetch('/api/account/'+path,{credentials:'same-origin',...options,headers:{...(typeof options.body==='string'?{'Content-Type':'application/json'}:{}),...options.headers}});const data=await response.json();if(!response.ok)throw Error(data.error||'Не удалось подключиться');return data;}
function profilePhoto(value){
 if(typeof value!=='string'||!value)return '';
 const music='https://pulse-vibe-music.desyatnichenkoiosyf2.chatgpt.site';
 try{
  const u=new URL(value,music);
  if(u.origin===location.origin&&u.pathname.startsWith('/pulse-avatar/'))return u.href;
  if(u.origin!==music||!u.pathname.startsWith('/api/avatar/'))return '';
  return location.hostname.endsWith('.onreza.app')?'/pulse-avatar/'+u.pathname.slice(12)+u.search:music+u.pathname+u.search;
 }catch{return '';}
}
function paintAccount(node,p){
 node.style.background=p?.color||'';
 const fallback=p?.emoji||p?.name?.[0]||'P';
 const src=profilePhoto(p?.avatar||pulseAccount?.user?.avatar);
 node.textContent=fallback;
 if(!src)return;
 const img=new Image();img.alt='';img.referrerPolicy='no-referrer';
 let retried=false;
 img.onerror=()=>{
  if(img.parentNode!==node)return;
  if(retried){node.textContent=fallback;return;}
  retried=true;setTimeout(()=>{if(img.parentNode===node)img.src=src;},2500);
 };
 node.replaceChildren(img);img.src=src;
}
function accountRender(){const member=!!pulseAccount;$('#accountGuest').hidden=member;$('#accountMember').hidden=!member;if(member){const p=pulseAccount.profile||pulseAccount.user;paintAccount(accountButton,p);paintAccount($('#accountAvatar'),p);text($('#accountDisplay'),p.name);text($('#accountMail'),pulseAccount.user.email);$('#profileName').value=p.name||'';$('#profileBio').value=p.bio||'';$('#profileColor').value=p.color||'#a59aff';$('#profileEmoji').value=p.emoji||'P';}else{accountButton.textContent='Войти';accountButton.style.background='';}}
accountButton.onclick=()=>{accountRender();accountDialog.showModal();};
$('#accountReset').onclick=()=>{accountMode='reset';accountChallenge=null;$('#accountCode').required=false;$('#accountNameRow').hidden=true;$('#accountCodeRow').hidden=true;text($('#accountSubmit'),'Отправить код восстановления');text($('#accountError'),'Укажи email и новый пароль. Затем подтверди код из письма.');};
$('#accountMode').onclick=()=>{accountChallenge=null;$('#accountCode').required=false;$('#accountCodeRow').hidden=true;accountMode=accountMode==='login'?'register':'login';$('#accountNameRow').hidden=accountMode==='login';$('#accountPassword').autocomplete=accountMode==='login'?'current-password':'new-password';text($('#accountSubmit'),accountMode==='login'?'Войти':'Создать аккаунт');text($('#accountMode'),accountMode==='login'?'Создать аккаунт Pulse':'Уже есть аккаунт');text($('#accountError'),'');};
$('#pulseLogin').onsubmit=async e=>{e.preventDefault();$('#accountSubmit').disabled=true;try{
 const credentials={email:$('#accountEmail').value,password:$('#accountPassword').value,name:$('#accountName').value};
 if(!accountChallenge){const d=await accountApi(accountMode,{method:'POST',body:JSON.stringify(credentials)});accountChallenge=d.challengeId;$('#accountCodeRow').hidden=false;$('#accountCode').required=true;text($('#accountSubmit'),'Подтвердить код');text($('#accountError'),'Код отправлен на почту. Он действует 10 минут.');$('#accountCode').focus();return;}
 const d=await accountApi('verify',{method:'POST',body:JSON.stringify({challengeId:accountChallenge,code:$('#accountCode').value,password:credentials.password})});
 accountChallenge=null;$('#accountCode').value='';$('#accountCodeRow').hidden=true;$('#accountCode').required=false;$('#accountPassword').value='';
 if(accountMode==='reset'){accountMode='login';text($('#accountSubmit'),'Войти');text($('#accountError'),'Пароль обновлён. Войди с новым паролем.');return;}
 await loadAccount(true);toast('Аккаунт Pulse подключён');
 }catch(error){text($('#accountError'),error.message);}finally{$('#accountSubmit').disabled=false;}};

async function loadAccount(merge=false){accountLoading=true;try{const d=await accountApi('me');if(!d.authenticated){pulseAccount=null;accountRender();return;}pulseAccount=d;accountRender();const remote=await accountApi('library');const guest={favorites:db.favorites,progress:db.progress};const userKey=KEY+'-account-'+d.user.id;const local=JSON.parse(localStorage.getItem(userKey)||'null');db.favorites=merge?[...new Set([...(remote.favorites||[]),...guest.favorites])]:remote.favorites||[];db.progress={...(remote.progress||{})};for(const [id,p] of Object.entries(local?.progress||{}))if(!db.progress[id]||p.updated>db.progress[id].updated)db.progress[id]=p;if(merge)for(const [id,p] of Object.entries(guest.progress))if(!db.progress[id]||p.updated>db.progress[id].updated)db.progress[id]=p;accountRender();render();if(merge)await accountApi('library',{method:'POST',body:JSON.stringify({favorites:db.favorites,progress:db.progress})});}catch(error){text($('#accountStatus'),error.message);}finally{accountLoading=false,accountChallenge=null;}}
const guestSave=save;save=function(){if(accountLoading)return false;if(!pulseAccount)return guestSave();try{localStorage.setItem(KEY+'-account-'+pulseAccount.user.id,JSON.stringify({favorites:db.favorites,progress:db.progress}));clearTimeout(accountTimer);accountTimer=setTimeout(()=>accountApi('library',{method:'POST',body:JSON.stringify({favorites:db.favorites,progress:db.progress})}).catch(e=>text($('#accountStatus'),e.message)),900);return true;}catch{return false;}};
$('#pulseProfile').onsubmit=async e=>{e.preventDefault();try{const d=await accountApi('profile',{method:'POST',body:JSON.stringify({name:$('#profileName').value,bio:$('#profileBio').value,color:$('#profileColor').value,emoji:$('#profileEmoji').value})});pulseAccount.profile=d.profile;accountRender();text($('#accountStatus'),'Профиль сохранён');}catch(error){text($('#accountStatus'),error.message);}};
$('#accountPhoto').onchange=async e=>{const file=e.target.files[0];if(!file)return;const url=URL.createObjectURL(file);try{if(file.size>15*1024*1024)throw Error('Выбери фото до 15 МБ');const img=new Image();img.src=url;await img.decode();const canvas=document.createElement('canvas');canvas.width=canvas.height=256;const size=Math.min(img.naturalWidth,img.naturalHeight);canvas.getContext('2d').drawImage(img,(img.naturalWidth-size)/2,(img.naturalHeight-size)/2,size,size,0,0,256,256);const blob=await new Promise(r=>canvas.toBlob(r,'image/jpeg',.88));const d=await accountApi('avatar',{method:'POST',body:blob,headers:{'Content-Type':'image/jpeg'}});pulseAccount.profile.avatar=d.avatar;accountRender();text($('#accountStatus'),'Фото обновлено в Pulse');}catch(error){text($('#accountStatus'),error.message);}finally{URL.revokeObjectURL(url);e.target.value='';}};
$('#accountLogout').onclick=async()=>{clearTimeout(accountTimer);try{if(pulseAccount)await accountApi('library',{method:'POST',body:JSON.stringify({favorites:db.favorites,progress:db.progress})}).catch(()=>{});await accountApi('logout',{method:'POST'});}catch(error){text($('#accountStatus'),'Не удалось выйти. Проверь соединение и повтори.');return;}pulseAccount=null;const guest=JSON.parse(localStorage.getItem(KEY)||'null');db.favorites=guest?.favorites||[];db.progress=guest?.progress||{};accountRender();render();};
loadAccount();
