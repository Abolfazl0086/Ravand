(function(){
'use strict';
const URL='https://yubzeruocbthzrgnenqh.supabase.co',KEY='sb_publishable_S39Y292pmmI2gZNCqvWZkg_s7qO2t5s';
let client=null,session=null,mode='email',busy=false,pendingEmail=null;const provisionedUsers=new Set(),provisioningUsers=new Map();
const css=`#rv-auth-card .rv-entry-choices{display:block;margin-top:16px}#rv-auth-card .rv-entry-choices .rv-actions{grid-template-columns:1fr;gap:10px}#rv-auth-card .rv-entry-choices button{min-height:52px;font-weight:650}#rv-auth-card .rv-entry-choices #rv-auth-guest{background:#20c99b;color:#04271f;border:0;font-weight:800}

#rv-auth-overlay{position:fixed;inset:0;z-index:100000;background:#0009;backdrop-filter:blur(7px);display:none;place-items:center;padding:16px;direction:rtl;font-family:Vazirmatn,Tahoma,sans-serif}
#rv-auth-card{width:min(520px,100%);max-height:min(92dvh,860px);overflow:auto;background:linear-gradient(155deg,var(--card,#10211f),var(--side,#0b1917));color:var(--tx,#f0f7f5);border:1px solid color-mix(in srgb,var(--ac,#31e6c0) 24%,var(--bd,#1d3732));border-radius:28px;padding:24px;box-shadow:0 28px 90px #0009}
#rv-auth-card .rv-profile-head{display:flex;align-items:center;gap:14px;padding:18px 16px;margin:12px 0 18px;border:1px solid var(--bd);border-radius:20px;background:linear-gradient(135deg,color-mix(in srgb,var(--ac) 12%,var(--card2)),var(--card2))}
#rv-auth-card .rv-profile-mark{flex:0 0 58px;width:58px;height:58px;border-radius:20px;display:grid;place-items:center;background:var(--ac);color:#05241d;font-size:25px;font-weight:800}
#rv-auth-card .rv-profile-head h3{font-size:18px;margin:0 0 4px;overflow-wrap:anywhere}#rv-auth-card .rv-profile-head p{margin:0;font-size:12px}
#rv-auth-card .rv-profile-form{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:9px;align-items:end;margin:12px 0 18px}#rv-auth-card .rv-profile-form label{grid-column:1/-1;margin:0;font-weight:600}#rv-auth-card .rv-profile-form input{direction:rtl;text-align:right}#rv-auth-card .rv-profile-form button{white-space:nowrap}
#rv-auth-card details.rv-security{border:1px solid var(--bd);border-radius:16px;padding:12px 14px;margin:12px 0}#rv-auth-card details.rv-security summary{cursor:pointer;font-weight:700;color:var(--ac);padding:4px}#rv-auth-card .rv-actions{gap:8px}#rv-auth-card .rv-actions button{width:100%;text-align:center}#rv-auth-card #rv-signout{border-color:#a8445055;color:#ff8a96}
#rv-auth-card .rv-account-foot{font-size:12px;text-align:center;margin-top:12px}
.rv-profile-initial{font-weight:800;font-size:17px}
#rv-auth-overlay.open{display:grid}
#rv-auth-card{width:min(440px,100%);max-height:92dvh;overflow:auto;background:var(--card,#10211f);color:var(--tx,#f0f7f5);border:1px solid var(--bd,#1d3732);border-radius:24px;padding:22px;box-shadow:0 20px 70px #0008}
#rv-auth-card h2{font-size:21px;margin:0 0 8px}#rv-auth-card p{color:var(--mu,#9baeaa);line-height:1.9;margin:8px 0}
#rv-auth-card label{display:block;font-size:13px;margin:12px 0 6px}
#rv-auth-card input{width:100%;padding:12px;border:1px solid var(--bd,#1d3732);border-radius:12px;background:var(--card2,#0b1917);color:inherit;box-sizing:border-box;direction:ltr;text-align:left}
#rv-auth-card .rv-actions{display:grid;gap:9px;margin-top:16px}
#rv-auth-card button{border:1px solid var(--bd,#1d3732);border-radius:13px;padding:11px 14px;cursor:pointer;color:inherit;background:var(--card2,#0b1917)}
#rv-auth-card button.primary{background:#20c99b;color:#04271f;border:0;font-weight:700}
#rv-auth-card button:disabled{opacity:.55}#rv-auth-card .rv-close{float:left;border-radius:50%;width:36px;height:36px;padding:0}
#rv-auth-msg{font-size:13px;min-height:24px;overflow-wrap:anywhere}#rv-auth-msg.error{color:#ff6978}#rv-auth-msg.ok{color:#39d8a6}
`;
function el(tag,attrs={},txt){const n=document.createElement(tag);Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,v));if(txt!=null)n.textContent=txt;return n}
function mount(){
 if(document.getElementById('rv-auth-overlay'))return;
 const st=el('style');st.textContent=css;document.head.appendChild(st);
 const ov=el('div',{id:'rv-auth-overlay',role:'dialog','aria-modal':'true','aria-label':'حساب کاربری Ravand'});
 ov.innerHTML='<section id="rv-auth-card"><button class="rv-close" id="rv-auth-close" aria-label="بستن">×</button><h2>حساب Ravand</h2><p id="rv-auth-sub">برای همگام‌سازی و نگهداری امن اطلاعات، وارد حساب شو یا حساب مهمان بساز.</p><div id="rv-auth-body"></div><p id="rv-auth-msg" aria-live="polite"></p></section>';
 document.body.appendChild(ov);ov.addEventListener('click',e=>{if(e.target===ov)close()});ov.querySelector('#rv-auth-close').onclick=close;
}
function body(){return document.getElementById('rv-auth-body')}function msg(t,kind=''){const n=document.getElementById('rv-auth-msg');n.textContent=t||'';n.className=kind}
function open(){mount();render();document.getElementById('rv-auth-overlay').classList.add('open');}
function close(){const n=document.getElementById('rv-auth-overlay');if(n)n.classList.remove('open')}
function updateProfileTrigger(){const button=document.querySelector('[data-profile-toggle],.global-profile');if(!button)return;const u=session?.user,meta=u?.user_metadata||{},name=String(meta.display_name||meta.full_name||meta.name||'').trim();button.setAttribute('aria-label',name?'پروفایل '+name:'پروفایل');button.title=name||'پروفایل';if(name){button.textContent=Array.from(name)[0].toLocaleUpperCase('fa');button.classList.add('rv-profile-initial')}else if(button.classList.contains('rv-profile-initial')){button.classList.remove('rv-profile-initial');button.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"></circle><path d="M4 21a8 8 0 0 1 16 0"></path></svg>'}}
function render(){
 const b=body();if(!b)return;b.replaceChildren();updateProfileTrigger();
 if(session){
  const u=session.user,meta=u.user_metadata||{},identity=u.email||('مهمان · '+u.id.slice(0,8)),displayName=String(meta.display_name||meta.full_name||meta.name||'').trim();
  const head=el('div',{class:'rv-profile-head'}),mark=el('div',{class:'rv-profile-mark','aria-hidden':'true'},displayName?Array.from(displayName)[0].toLocaleUpperCase('fa'):'ر');const info=el('div');info.append(el('h3',{},displayName||'پروفایل شما'),el('p',{},u.is_anonymous?'حساب مهمان':'حساب ایمیلی'));head.append(mark,info);b.append(head,el('p',{},identity));
  const profileForm=el('div',{class:'rv-profile-form'});profileForm.append(el('label',{for:'rv-profile-name'},'نام نمایشی'),el('input',{id:'rv-profile-name',type:'text',maxlength:'50',autocomplete:'nickname',placeholder:'نامی که در Ravand نمایش داده شود',value:displayName}),el('button',{id:'rv-profile-save',class:'primary'},'ذخیره نام'));b.append(profileForm);profileForm.querySelector('#rv-profile-save').onclick=async()=>{if(busy)return;const input=profileForm.querySelector('#rv-profile-name'),name=input.value.trim();if(!name||name.length>50){msg('نام باید بین ۱ تا ۵۰ نویسه باشد.','error');input.focus();return}busy=true;const save=profileForm.querySelector('button');save.disabled=true;msg('در حال ذخیره نام…');try{const {data,error}=await client.auth.updateUser({data:{...meta,display_name:name}});if(error)throw error;if(data?.user)session={...session,user:data.user};let timezone=null;try{timezone=Intl.DateTimeFormat().resolvedOptions().timeZone||null}catch{}const {error:profileError}=await client.rpc('bootstrap_current_user',{p_display_name:name,p_locale:'fa-IR',p_timezone:timezone});if(profileError)throw profileError;provisionedUsers.add(session.user.id);render();msg('نام پروفایل ذخیره و در حساب ثبت شد.','ok');window.dispatchEvent(new CustomEvent('ravand:profile-updated',{detail:{displayName:name}}));}catch(e){msg(friendly(e),'error')}finally{busy=false;if(save.isConnected)save.disabled=false}};
  const actions=el('div',{class:'rv-actions'});if(u.is_anonymous)actions.append(el('button',{id:'rv-link-email',class:'primary'},'ارتقای حساب مهمان به ایمیل'));actions.append(el('button',{id:'rv-device-bootstrap'},'اعتمادسازی اولین دستگاه'));actions.append(el('button',{id:'rv-account-dek-init'},'راه‌اندازی کلید رمزگذاری حساب'));actions.append(el('button',{id:'rv-dek-share-device'},'ارسال کلید حساب به دستگاه تأییدشده'));actions.append(el('button',{id:'rv-dek-receive-device'},'دریافت کلید حساب روی این دستگاه'));actions.append(el('button',{id:'rv-device-request'},'درخواست افزودن دستگاه با QR'));actions.append(el('button',{id:'rv-device-recover'},'بازیابی اعتماد دستگاه با کلید بازیابی'));actions.append(el('button',{id:'rv-device-approve'},'تأیید درخواست دستگاه'));actions.append(el('button',{id:'rv-device-finish'},'تکمیل ثبت دستگاه تأییدشده'));actions.append(el('button',{id:'rv-signout'},'خروج از حساب'));const security=el('details',{class:'rv-security'}),summary=el('summary',{},'امنیت حساب و دستگاه‌ها');security.append(summary,actions);b.append(security,el('p',{class:'rv-account-foot'},'پروفایل بدون تصویر ساخته می‌شود؛ برای حساب فقط نام نمایشی لازم است.'));
  const link=b.querySelector('#rv-link-email');if(link)link.onclick=()=>{mode='link';render();};const dev=b.querySelector('#rv-device-bootstrap');if(dev)dev.onclick=async()=>{if(busy)return;if(!window.RavandDevice){msg('ماژول اعتمادسازی بارگذاری نشده است.','error');return}busy=true;dev.disabled=true;msg('در حال ثبت و اعتمادسازی امن دستگاه…');try{await window.RavandDevice.bootstrap(client,session);msg('اعتمادسازی دستگاه انجام شد.','ok');}catch(e){msg(String(e.message||e),'error')}finally{busy=false;if(dev.isConnected)dev.disabled=false}};
 const dekInit=b.querySelector('#rv-account-dek-init');if(dekInit)dekInit.onclick=async()=>{if(busy)return;if(!window.RavandAccountKeys||!window.RavandDevice){msg('ماژول کلید حساب یا دستگاه بارگذاری نشده است.','error');return}if(session?.user?.is_anonymous){msg('ابتدا حساب مهمان را به حساب ایمیلی ارتقا بده.','error');return}const devices=(await window.RavandDevice.all()).filter(x=>x.userId===session.user.id);if(!devices.length){msg('ابتدا همین دستگاه را اعتمادسازی کن؛ کلید محلی دستگاه یافت نشد.','error');return}const ids=devices.map(x=>x.deviceId);const selected=window.prompt('شناسه دستگاهی را انتخاب کن که همین حالا اعتمادسازی اولیه‌اش در سرور تکمیل شده است:\\n'+ids.join('\\n'),ids[ids.length-1]);if(!selected)return;if(!ids.includes(selected)){msg('شناسه دستگاه متعلق به این حساب و مرورگر نیست.','error');return}if(!window.confirm('این اقدام کلید رمزگذاری حساب (DEK) را برای epoch اول ایجاد/بازیابی و مرجع epoch را در سرور ثبت می‌کند. هنوز داده‌های کارها و پروژه‌ها را رمزگذاری یا همگام‌سازی نمی‌کند. ادامه می‌دهی؟'))return;busy=true;dekInit.disabled=true;msg('در حال راه‌اندازی کلید رمزگذاری حساب…');try{const result=await window.RavandAccountKeys.bootstrapFirstDevice(session,selected,true);msg(result.initialized?'کلید رمزگذاری حساب ایجاد و epoch اول ثبت شد. داده‌های برنامه هنوز وارد همگام‌سازی رمز‌شده نشده‌اند.':'کلید محلی epoch اول موجود/بازیابی شد؛ وضعیت سرور بررسی شد.','ok');window.dispatchEvent(new CustomEvent('ravand:account-key-ready',{detail:{accountId:session.user.id,epoch:result.epoch,initialized:!!result.initialized}}));}catch(e){msg(String(e.message||e),'error')}finally{busy=false;if(dekInit.isConnected)dekInit.disabled=false}};
 const dekShare=b.querySelector('#rv-dek-share-device');if(dekShare)dekShare.onclick=async()=>{if(busy)return;if(!window.RavandAccountKeys||!window.RavandSync||!window.RavandDevice){msg('ماژول‌های رمزگذاری/دستگاه بارگذاری نشده‌اند.','error');return}if(session?.user?.is_anonymous){msg('ابتدا حساب مهمان را به حساب ایمیلی ارتقا بده.','error');return}try{const devices=(await window.RavandDevice.all()).filter(x=>x.userId===session.user.id);if(!devices.length)throw Error('کلید دستگاه محلی پیدا نشد.');const source=window.prompt('شناسه دستگاه فرستنده (باید trusted و فعال باشد):\\n'+devices.map(x=>x.deviceId).join('\\n'),devices[devices.length-1].deviceId);if(!source)return;if(!devices.some(x=>x.deviceId===source))throw Error('دستگاه فرستنده در مخزن محلی حساب نیست.');const target=window.prompt('شناسه دستگاه مقصد که ثبت و تأیید آن تکمیل شده است:');if(!target)return;if(!window.confirm('DEK جاری را به کلید عمومی دستگاه مقصد می‌پیچیم و فقط envelope رمز‌شده را به سرور می‌فرستیم. ادامه؟'))return;busy=true;dekShare.disabled=true;const epochInfo=await window.RavandSync.getAccountKeyEpoch(session,source),epoch=epochInfo?.current_epoch;if(!Number.isInteger(epoch)||epoch<1)throw Error('ابتدا DEK حساب را روی دستگاه trusted اولیه راه‌اندازی کن.');const pub=await window.RavandSync.getTrustedDeviceAgreementKey(session,source,target);const result=await window.RavandAccountKeys.shareEpochWithApprovedDevice(session,source,target,pub.agreement_public_key_base64,epoch,true);msg('envelope رمز‌شده برای دستگاه مقصد ثبت شد. اکنون روی دستگاه مقصد «دریافت کلید حساب» را اجرا کن.','ok');}catch(e){msg(String(e.message||e),'error')}finally{busy=false;if(dekShare.isConnected)dekShare.disabled=false}};
 const dekReceive=b.querySelector('#rv-dek-receive-device');if(dekReceive)dekReceive.onclick=async()=>{if(busy)return;if(!window.RavandAccountKeys||!window.RavandDevice){msg('ماژول‌های رمزگذاری/دستگاه بارگذاری نشده‌اند.','error');return}if(session?.user?.is_anonymous){msg('ابتدا حساب مهمان را به حساب ایمیلی ارتقا بده.','error');return}try{const devices=(await window.RavandDevice.all()).filter(x=>x.userId===session.user.id);if(!devices.length)throw Error('کلید دستگاه محلی پیدا نشد.');const id=window.prompt('شناسه همین دستگاه مقصد که ثبت و تأییدش کامل شده:\\n'+devices.map(x=>x.deviceId).join('\\n'),devices[devices.length-1].deviceId);if(!id)return;if(!devices.some(x=>x.deviceId===id))throw Error('دستگاه انتخابی متعلق به حساب محلی نیست.');if(!window.confirm('دریافت envelope مخصوص این دستگاه و ذخیره DEK به‌صورت non-extractable در IndexedDB انجام شود؟'))return;busy=true;dekReceive.disabled=true;const result=await window.RavandAccountKeys.receiveLatestEnvelope(session,id);msg(result.accepted?'کلید حساب دریافت و ذخیره شد؛ self-envelope محلی هم ثبت شد.':'کلید epoch جاری از قبل در این دستگاه موجود است.','ok');window.dispatchEvent(new CustomEvent('ravand:account-key-ready',{detail:{accountId:session.user.id,epoch:result.epoch,initialized:false,received:true}}));}catch(e){msg(String(e.message||e),'error')}finally{busy=false;if(dekReceive.isConnected)dekReceive.disabled=false}};
 const req=b.querySelector('#rv-device-request');if(req)req.onclick=async()=>{try{const d=await window.RavandDevice.requestApproval(session);window.prompt('QR payload را به دستگاه قبلی منتقل کن:',d.qrPayload);msg('درخواست دستگاه ساخته شد؛ روی دستگاه قبلی تأییدش کن.','ok')}catch(e){msg(String(e.message||e),'error')}};
 const rec=b.querySelector('#rv-device-recover');if(rec)rec.onclick=async()=>{if(busy)return;if(!window.RavandDevice){msg('ماژول دستگاه بارگذاری نشده است.','error');return}try{const challengeId=window.prompt('شناسه challenge دستگاه جدید را وارد کن:');if(!challengeId)return;const secret=window.prompt('کلید بازیابی ۳۲ بایتی Base64 را وارد کن. این کلید از طریق HTTPS به سرویس Supabase می‌رسد و در تابع فقط برای محاسبه hash و تطبیق استفاده می‌شود؛ ذخیره plaintext انجام نمی‌شود:');if(!secret)return;const devices=await window.RavandDevice.all(),pending=devices.filter(x=>x.userId===session.user.id&&x.registrationMessage);if(!pending.length)throw Error('ابتدا روی همین دستگاه «درخواست افزودن دستگاه با QR» را ایجاد کن؛ کلید خصوصی pending باید محلی باشد.');const id=window.prompt('شناسه دستگاه pending:\\n'+pending.map(x=>x.deviceId).join('\\n'),pending[pending.length-1].deviceId);if(!id)return;if(!pending.some(x=>x.deviceId===id))throw Error('دستگاه pending محلی پیدا نشد.');if(!window.confirm('این کلید فقط challenge ثبت دستگاه را تأیید می‌کند؛ کلید رمزگذاری داده‌ها (DEK) را بازیابی نمی‌کند. ادامه؟'))return;busy=true;rec.disabled=true;msg('در حال اعتبارسنجی کلید بازیابی و تأیید دستگاه…');await window.RavandDevice.recoverApproval(session,challengeId,secret);await window.RavandDevice.completeApproved(session,challengeId,id);msg('دستگاه با کلید بازیابی ثبت شد. اگر DEK فقط روی دستگاه‌های ازدست‌رفته بوده، داده‌های رمز‌شده هنوز قابل بازیابی نیستند.','ok');}catch(e){msg(String(e.message||e),'error')}finally{busy=false;if(rec.isConnected)rec.disabled=false}};
 const fin=b.querySelector('#rv-device-finish');if(fin)fin.onclick=async()=>{try{const challengeId=window.prompt('شناسه challenge را وارد کن:');if(!challengeId)return;const devices=await window.RavandDevice.all(),mine=devices.filter(x=>x.userId===session.user.id&&x.registrationMessage);if(!mine.length)throw Error('اطلاعات ثبت دستگاه pending در این مرورگر پیدا نشد.');const id=window.prompt('شناسه دستگاه pending:\\n'+mine.map(x=>x.deviceId).join('\\n'),mine[mine.length-1].deviceId);if(!id)return;await window.RavandDevice.completeApproved(session,challengeId,id);msg('ثبت دستگاه تکمیل شد.','ok')}catch(e){msg(String(e.message||e),'error')}};
 const ap=b.querySelector('#rv-device-approve');if(ap)ap.onclick=async()=>{try{const list=await window.RavandDevice.all(),mine=list.filter(x=>x.userId===session.user.id);if(!mine.length)throw Error('کلید دستگاهی در این مرورگر ثبت نشده.');const id=window.prompt('شناسه دستگاه تأییدکننده:\\n'+mine.map(x=>x.deviceId).join('\\n'),mine[0].deviceId);if(!id)return;let payload=window.prompt('QR payload یا challengeId دستگاه جدید:');if(!payload)return;let challengeId=payload.trim();try{const j=JSON.parse(challengeId);challengeId=j.challengeId||j.challenge_id||challengeId}catch{}await window.RavandDevice.approve(session,challengeId,id);msg('درخواست تأیید شد؛ در دستگاه جدید ثبت نهایی را انجام بده.','ok')}catch(e){msg(String(e.message||e),'error')}};
  b.querySelector('#rv-signout').onclick=async()=>{if(busy)return;busy=true;try{const {error}=await client.auth.signOut();if(error)throw error;session=null;render();msg('از حساب خارج شدی.','ok')}catch(e){msg(friendly(e),'error')}finally{busy=false}};
  if(mode==='link'&&!u.is_anonymous){msg('این حساب ایمیلی دارد.')}else if(mode==='link'){emailForm(true)}
  return;
 }
 const intro=el('p',{},'برای ادامه یکی از سه روش زیر را انتخاب کن.');
 const form=el('div',{class:'rv-entry-choices'});
 form.innerHTML='<div class="rv-actions"><button class="primary" id="rv-auth-guest">ورود به‌صورت مهمان</button><button id="rv-auth-signin">ورود به حساب</button><button id="rv-auth-signup">ثبت‌نام حساب جدید</button></div><p class="rv-account-foot">حساب مهمان بدون ایمیل ساخته می‌شود. برای همگام‌سازی چنددستگاهی، بعداً می‌توانی آن را به ایمیل پیوند بدهی.</p>';
 b.append(intro,form);
 form.querySelector('#rv-auth-guest').onclick=guest;
 form.querySelector('#rv-auth-signin').onclick=()=>{mode='signin';emailForm(false)};
 form.querySelector('#rv-auth-signup').onclick=()=>{mode='signup';emailForm(false)};
}
function emailForm(link){
 const b=body();b.replaceChildren();
 const title=link?'ایمیل را وارد کن تا حساب مهمان به حساب ایمیلی تبدیل شود.':mode==='signup'?'برای ثبت‌نام حساب جدید، ایمیلت را وارد کن.':'برای ورود، ایمیل حسابی را که قبلاً ساخته‌ای وارد کن.';
 b.append(el('p',{},title));
 const f=el('div');f.innerHTML='<label for="rv-auth-email">ایمیل</label><input id="rv-auth-email" type="email" autocomplete="email" placeholder="name@example.com" required><div class="rv-actions"><button class="primary" id="rv-auth-send">'+(link?'ارسال کد پیوند':mode==='signup'?'ارسال کد ثبت‌نام':'ارسال کد ورود')+'</button><button id="rv-auth-back">بازگشت به انتخاب روش</button></div>';b.append(f);f.querySelector('#rv-auth-send').onclick=sendOtp;f.querySelector('#rv-auth-back').onclick=()=>{mode='email';render();msg('')};
}
function email(){return (document.getElementById('rv-auth-email')?.value||'').trim().toLowerCase()}
async function sendOtp(){
 if(busy)return;const e=email()||pendingEmail;if(!/^\\S+@\\S+\\.\\S+$/.test(e)){msg('ایمیل معتبر وارد کن.','error');return}
 busy=true;msg('در حال ارسال کد…');try{
  if(session?.user?.is_anonymous){
   if(mode==='link'&&pendingEmail===e){const {error}=await client.auth.resend({type:'email_change',email:e});if(error)throw error}
   else{const {error}=await client.auth.updateUser({email:e});if(error)throw error;mode='link';pendingEmail=e}
  }else{
   const {error}=await client.auth.signInWithOtp({email:e,options:{shouldCreateUser:mode==='signup',emailRedirectTo:location.origin+location.pathname}});if(error)throw error;
   pendingEmail=e;
  }
  const b=body();b.innerHTML='<p>کد ارسال‌شده به '+esc(e)+' را وارد کن.</p><label for="rv-auth-token">کد یک‌بارمصرف</label><input id="rv-auth-token" inputmode="numeric" autocomplete="one-time-code" maxlength="8" placeholder="کد ایمیل"><div class="rv-actions"><button class="primary" id="rv-auth-verify">تأیید کد</button><button id="rv-auth-resend">ارسال دوباره</button></div>';
  b.querySelector('#rv-auth-verify').onclick=()=>verify(e,mode);b.querySelector('#rv-auth-resend').onclick=sendOtp;msg('کد ارسال شد. پوشه Spam را هم بررسی کن.','ok');
 }catch(x){msg(friendly(x),'error')}finally{busy=false}
}
async function verify(e,type){
 if(busy)return;const token=(document.getElementById('rv-auth-token')?.value||'').trim();if(token.length<6){msg('کد کامل را وارد کن.','error');return}
 busy=true;msg('در حال تأیید…');try{
  let result;
  if(type==='link'&&session?.user?.is_anonymous){
   result=await client.auth.verifyOtp({email:e,token,type:'email_change'});
  }else{
   result=await client.auth.verifyOtp({email:e,token,type:'email'});
  }
  if(result.error)throw result.error;
  session=result.data.session||session;mode='email';render();const provisioned=await provisionAccount(session);msg(provisioned?'احراز هویت و آماده‌سازی حساب موفق بود.':'ورود انجام شد؛ آماده‌سازی پروفایل سمت سرور ناموفق بود، دوباره تلاش کن یا اتصال را بررسی کن.',provisioned?'ok':'error');window.dispatchEvent(new CustomEvent('ravand:auth-changed',{detail:{session}}));
 }catch(x){msg(friendly(x),'error')}finally{busy=false}
}
async function provisionAccount(s){
 if(!s?.user?.id||!client)return false;
 const uid=s.user.id;if(provisionedUsers.has(uid))return true;if(provisioningUsers.has(uid))return provisioningUsers.get(uid);
 const job=(async()=>{const meta=s.user.user_metadata||{};let timezone=null;try{timezone=Intl.DateTimeFormat().resolvedOptions().timeZone||null}catch{}
  const {error}=await client.rpc('bootstrap_current_user',{p_display_name:meta.display_name||meta.full_name||meta.name||null,p_locale:'fa-IR',p_timezone:timezone});
  if(error)throw error;provisionedUsers.add(uid);return true;
 })();provisioningUsers.set(uid,job);try{return await job}catch(e){console.warn('Ravand account provisioning failed',e);return false}finally{provisioningUsers.delete(uid)}
}
function friendly(e){const s=String(e?.message||e||'خطای ناشناخته');if(/anonymous.*disabled|anonymous sign-ins.*disabled/i.test(s))return 'ورود مهمان در Supabase فعال نیست؛ Anonymous Sign-Ins را فعال کن.';if(/rate limit/i.test(s))return 'محدودیت ارسال کد؛ کمی بعد دوباره تلاش کن.';if(/invalid.*otp|otp.*expired/i.test(s))return 'کد نادرست یا منقضی شده است.';return s}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
async function guest(){
 if(busy)return;
 busy=true;msg('در حال ساخت حساب مهمان…');
 try{
  const {data,error}=await client.auth.signInAnonymously();
  if(error)throw error;
  session=data.session;mode='email';render();const provisioned=await provisionAccount(session);
  msg(provisioned?'حساب مهمان ساخته و در سرور آماده شد. برای همگام‌سازی چنددستگاهی بعداً ایمیل را پیوند بده.':'حساب مهمان ساخته شد، اما آماده‌سازی پروفایل سرور ناموفق بود. اتصال را بررسی و دوباره وارد شو.',provisioned?'ok':'error');
  window.dispatchEvent(new CustomEvent('ravand:auth-changed',{detail:{session}}));
 }catch(e){msg(friendly(e),'error')}finally{busy=false}
}
async function init(){
 mount();if(!window.supabase?.createClient){msg('کتابخانه Supabase بارگذاری نشد. اتصال اینترنت را بررسی کن.','error');return}
 client=window.supabase.createClient(URL,KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storage:localStorage,storageKey:'ravand-auth-v1'}});
 const prior=localStorage.getItem('rv1')||localStorage.getItem('karha-v1');if(prior){try{const parsed=JSON.parse(prior);const snapshot=JSON.stringify(parsed);localStorage.setItem('ravand-local-backup-before-auth',snapshot)}catch(e){console.warn('Ravand pre-auth local snapshot skipped',e)}}
 const {data}=await client.auth.getSession();session=data.session;if(session)await provisionAccount(session);client.auth.onAuthStateChange((_event,s)=>{session=s;render();window.dispatchEvent(new CustomEvent('ravand:auth-changed',{detail:{session:s}}));if(s)setTimeout(()=>{provisionAccount(s)},0)});
 window.RavandAuth={open,close,getSession:()=>session,getClient:()=>client};
 document.addEventListener('click',e=>{const b=e.target.closest('[data-profile-toggle],.global-profile,[data-go="profile"],.av');if(b){e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();open()}},true);
 if(new URLSearchParams(location.search).has('auth'))open();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();