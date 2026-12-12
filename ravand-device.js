(function(){
'use strict';
const endpoint='https://yubzeruocbthzrgnenqh.supabase.co/functions/v1/device-registration';
const anon='sb_publishable_S39Y292pmmI2gZNCqvWZkg_s7qO2t5s';
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b)));
const uuid=()=>crypto.randomUUID();
function db(){return new Promise((resolve,reject)=>{const r=indexedDB.open('ravand-device-v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('keys');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
async function save(v){const d=await db();return new Promise((res,rej)=>{const t=d.transaction('keys','readwrite');t.objectStore('keys').put(v,v.deviceId);t.oncomplete=()=>res();t.onerror=()=>rej(t.error)})}
async function load(id){const d=await db();return new Promise((res,rej)=>{const t=d.transaction('keys','readonly'),q=t.objectStore('keys').get(id);q.onsuccess=()=>res(q.result||null);q.onerror=()=>rej(q.error)})}
async function all(){const d=await db();return new Promise((res,rej)=>{const t=d.transaction('keys','readonly'),q=t.objectStore('keys').getAll();q.onsuccess=()=>res(q.result||[]);q.onerror=()=>rej(q.error)})}
async function call(session,body){const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','apikey':anon,'Authorization':'Bearer '+session.access_token},body:JSON.stringify(body)});let j={};try{j=await r.json()}catch{}if(!r.ok)throw Error(j.error||('HTTP '+r.status));return j}
async function bootstrap(client,session){
 if(!session?.user?.id)throw Error('ابتدا وارد حساب شو.');
 if(!crypto?.subtle||!indexedDB)throw Error('این مرورگر WebCrypto یا ذخیره‌سازی امن کلید را پشتیبانی نمی‌کند.');
 if(!crypto.randomUUID)throw Error('مولد شناسه امن این مرورگر در دسترس نیست.');
 const recovery=new Uint8Array(32);crypto.getRandomValues(recovery);const recoveryB64=b64(recovery);
 const saved=window.prompt('این کلید بازیابی ۳۲ بایتی را در جای امن و خارج از گوشی ذخیره کن. برای ادامه متن را دقیقاً وارد کن:',recoveryB64);
 if(saved===null||saved!==recoveryB64)throw Error('ثبت دستگاه لغو شد؛ کلید بازیابی را دقیقاً ذخیره و تأیید کن.');
 let ed,x;
 try{
  ed=await crypto.subtle.generateKey({name:'Ed25519'},true,['sign','verify']);
  x=await crypto.subtle.generateKey({name:'X25519'},true,['deriveBits']);
 }catch(e){throw Error('پشتیبانی Ed25519/X25519 در WebView فعلی موجود نیست؛ ثبت امن متوقف شد.')}
 const edPub=await crypto.subtle.exportKey('raw',ed.publicKey),edPriv=await crypto.subtle.exportKey('pkcs8',ed.privateKey);
 const xPub=await crypto.subtle.exportKey('raw',x.publicKey),xPriv=await crypto.subtle.exportKey('pkcs8',x.privateKey);
 const signingPrivate=await crypto.subtle.importKey('pkcs8',edPriv,{name:'Ed25519'},false,['sign']);
 const agreementPrivate=await crypto.subtle.importKey('pkcs8',xPriv,{name:'X25519'},false,['deriveBits']);
 const deviceId=uuid();
 await save({deviceId,userId:session.user.id,signingPrivate,agreementPrivate,signingPublic:b64(edPub),agreementPublic:b64(xPub),createdAt:Date.now()});
 const issued=await call(session,{action:'issue',deviceId,signingPublicKey:b64(edPub),agreementPublicKey:b64(xPub),deviceLabel:'Ravand trusted device',platform:'webcrypto',bootstrapFirstDevice:true,recoverySecret:recoveryB64});
 // The issue RPC already marks a no-device bootstrap challenge approved and stores its recovery hash.
 const sig=await crypto.subtle.sign({name:'Ed25519'},signingPrivate,new TextEncoder().encode(issued.deviceSigningMessage));
 await call(session,{action:'complete',challengeId:issued.challengeId,signature:b64(sig)});
 return {deviceId,signingFingerprint:Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',edPub)),b=>b.toString(16).padStart(2,'0')).join('')};
}
async function requestApproval(session){
 if(!session)throw Error('ابتدا وارد حساب شو.');
 const ed=await crypto.subtle.generateKey({name:'Ed25519'},true,['sign','verify']),x=await crypto.subtle.generateKey({name:'X25519'},true,['deriveBits']);
 const edPub=await crypto.subtle.exportKey('raw',ed.publicKey),edPriv=await crypto.subtle.exportKey('pkcs8',ed.privateKey),xPub=await crypto.subtle.exportKey('raw',x.publicKey),xPriv=await crypto.subtle.exportKey('pkcs8',x.privateKey),deviceId=uuid();
 const signingPrivate=await crypto.subtle.importKey('pkcs8',edPriv,{name:'Ed25519'},false,['sign']),agreementPrivate=await crypto.subtle.importKey('pkcs8',xPriv,{name:'X25519'},false,['deriveBits']);
 const issued=await call(session,{action:'issue',deviceId,signingPublicKey:b64(edPub),agreementPublicKey:b64(xPub),deviceLabel:'Ravand additional device',platform:'webcrypto',bootstrapFirstDevice:false});
 await save({deviceId,userId:session.user.id,signingPrivate,agreementPrivate,signingPublic:b64(edPub),agreementPublic:b64(xPub),registrationMessage:issued.deviceSigningMessage,createdAt:Date.now()});
 return {deviceId,challengeId:issued.challengeId,qrPayload:JSON.stringify({version:1,challengeId:issued.challengeId,deviceId}),expiresAtEpoch:issued.expiresAtEpoch};
}
async function approve(session,challengeId,approverDeviceId){
 const local=await load(approverDeviceId);if(!local||local.userId!==session.user.id)throw Error('کلید خصوصی دستگاه تأییدکننده در این مرورگر پیدا نشد.');
 const inspected=await call(session,{action:'inspect',challengeId,approverDeviceId});
 const signature=await crypto.subtle.sign({name:'Ed25519'},local.signingPrivate,new TextEncoder().encode(inspected.approvalSigningMessage));
 return await call(session,{action:'approve',challengeId,approverDeviceId,signature:b64(signature)});
}
async function recoverApproval(session,challengeId,recoverySecret){
 if(!session?.user?.id)throw Error('ابتدا با ایمیل وارد حساب شو.');
 if(!/^[0-9a-f-]{36}$/i.test(challengeId))throw Error('invalid_challenge_id');
 if(typeof recoverySecret!=='string')throw Error('invalid_recovery_secret');
 let raw;try{raw=Uint8Array.from(atob(recoverySecret),c=>c.charCodeAt(0))}catch{throw Error('invalid_recovery_secret_base64')}
 if(raw.length!==32||btoa(String.fromCharCode(...raw))!==recoverySecret)throw Error('recovery_secret_must_be_canonical_32_byte_base64');
 const result=await call(session,{action:'recover',challengeId,recoverySecret});
 raw.fill(0);
 return result;
}
async function completeApproved(session,challengeId,deviceId){
 const local=await load(deviceId);if(!local||local.userId!==session.user.id||!local.registrationMessage)throw Error('کلید یا پیام ثبت این دستگاه پیدا نشد.');
 const sig=await crypto.subtle.sign({name:'Ed25519'},local.signingPrivate,new TextEncoder().encode(local.registrationMessage));
 return await call(session,{action:'complete',challengeId,signature:b64(sig)});
}
window.RavandDevice={bootstrap,requestApproval,approve,recoverApproval,completeApproved,all};
})();