/* Ravand E2EE v1 cryptographic primitives.
 * No storage/network/UI side effects. Fail closed if WebCrypto is unavailable.
 */
(function (root) {
  'use strict';
  const VERSION = 1;
  const WRAP_MAGIC = new Uint8Array([0x52,0x56,0x45,0x31]); // RVE1
  const enc = new TextEncoder();
  const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));
  const unb64 = value => {
    if (typeof value !== 'string' || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value))
      throw new Error('invalid_base64');
    return Uint8Array.from(atob(value), c => c.charCodeAt(0));
  };
  const random = n => { const a=new Uint8Array(n); crypto.getRandomValues(a); return a; };
  const json = v => enc.encode(JSON.stringify(v));
  const assert = (v, code) => { if (!v) throw new Error(code); };
  function aadForRecord(m) {
    assert(m && typeof m.accountId==='string' && typeof m.entityType==='string' &&
      typeof m.entityId==='string' && Number.isSafeInteger(m.revision) && m.revision>=0 &&
      ['upsert','delete','restore'].includes(m.operation) &&
      Number.isInteger(m.keyEpoch) && m.keyEpoch>=1, 'invalid_record_metadata');
    return json(['ravand-e2ee',VERSION,m.accountId,m.entityType,m.entityId,m.revision,m.operation,m.keyEpoch]);
  }
  async function importDek(raw, extractable=false) {
    assert(raw instanceof Uint8Array && raw.byteLength===32,'invalid_dek');
    return crypto.subtle.importKey('raw',raw,{name:'AES-GCM'},extractable,['encrypt','decrypt']);
  }
  async function createDek() {
    const raw=random(32);
    try { return {key:await importDek(raw,false), rawForWrapping:raw}; }
    catch(e){raw.fill(0);throw e;}
  }
  async function encryptRecord(key, metadata, value) {
    const nonce=random(12), plaintext=enc.encode(JSON.stringify(value));
    const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv:nonce,additionalData:aadForRecord(metadata),tagLength:128},key,plaintext);
    return {protocolVersion:VERSION,suite:'A256GCM',keyEpoch:metadata.keyEpoch,nonceBase64:b64(nonce),ciphertextBase64:b64(cipher)};
  }
  async function decryptRecord(key, metadata, envelope) {
    assert(envelope && envelope.protocolVersion===VERSION && envelope.suite==='A256GCM' &&
      envelope.keyEpoch===metadata.keyEpoch,'unsupported_cipher_envelope');
    const nonce=unb64(envelope.nonceBase64), cipher=unb64(envelope.ciphertextBase64);
    assert(nonce.byteLength===12 && cipher.byteLength>=16,'invalid_cipher_envelope');
    const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:nonce,additionalData:aadForRecord(metadata),tagLength:128},key,cipher);
    return JSON.parse(new TextDecoder().decode(plain));
  }
  function wrapAad(accountId,epoch,senderDeviceId,targetDeviceId) {
    assert([accountId,senderDeviceId,targetDeviceId].every(v=>typeof v==='string'&&v.length>0)&&Number.isInteger(epoch)&&epoch>0,'invalid_wrap_metadata');
    return json(['ravand-e2ee-wrap',VERSION,accountId,epoch,senderDeviceId,targetDeviceId]);
  }
  async function deriveWrapKey(shared,salt) {
    const base=await crypto.subtle.importKey('raw',shared,'HKDF',false,['deriveKey']);
    return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt,info:enc.encode('ravand/e2ee/account-dek-wrap/v1')},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  }
  async function wrapAccountDek(dekRaw,targetAgreementPublicRaw,meta) {
    assert(dekRaw instanceof Uint8Array&&dekRaw.length===32,'invalid_dek');
    assert(targetAgreementPublicRaw instanceof Uint8Array&&targetAgreementPublicRaw.length===32,'invalid_x25519_public_key');
    const eph=await crypto.subtle.generateKey({name:'X25519'},true,['deriveBits']);
    const target=await crypto.subtle.importKey('raw',targetAgreementPublicRaw,{name:'X25519'},false,[]);
    const shared=new Uint8Array(await crypto.subtle.deriveBits({name:'X25519',public:target},eph.privateKey,256));
    const salt=random(32),nonce=random(12),key=await deriveWrapKey(shared,salt);
    const cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv:nonce,additionalData:wrapAad(meta.accountId,meta.epoch,meta.senderDeviceId,meta.targetDeviceId),tagLength:128},key,dekRaw));
    const ephPub=new Uint8Array(await crypto.subtle.exportKey('raw',eph.publicKey));
    shared.fill(0);
    const out=new Uint8Array(4+32+32+12+cipher.length);let p=0;
    for(const part of [WRAP_MAGIC,ephPub,salt,nonce,cipher]){out.set(part,p);p+=part.length;}
    return b64(out);
  }
  async function unwrapAccountDek(envelopeBase64,recipientPrivateKey,meta) {
    const bytes=unb64(envelopeBase64);assert(bytes.length===4+32+32+12+48,'invalid_wrap_envelope_length');
    assert(WRAP_MAGIC.every((b,i)=>bytes[i]===b),'invalid_wrap_magic');
    let p=4;const ephRaw=bytes.slice(p,p+=32),salt=bytes.slice(p,p+=32),nonce=bytes.slice(p,p+=12),cipher=bytes.slice(p);
    const eph=await crypto.subtle.importKey('raw',ephRaw,{name:'X25519'},false,[]);
    const shared=new Uint8Array(await crypto.subtle.deriveBits({name:'X25519',public:eph},recipientPrivateKey,256));
    const key=await deriveWrapKey(shared,salt);
    const raw=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:nonce,additionalData:wrapAad(meta.accountId,meta.epoch,meta.senderDeviceId,meta.targetDeviceId),tagLength:128},key,cipher));
    shared.fill(0);assert(raw.length===32,'invalid_unwrapped_dek');
    return {raw,key:await importDek(raw,false)};
  }
  function dekDb(){return new Promise((resolve,reject)=>{const r=indexedDB.open('ravand-e2ee-v1',2);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains('deks'))r.result.createObjectStore('deks');if(!r.result.objectStoreNames.contains('local-wraps'))r.result.createObjectStore('local-wraps');};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
  function dekId(accountId,epoch){assert(typeof accountId==='string'&&accountId.length>0&&Number.isInteger(epoch)&&epoch>0,'invalid_dek_storage_identity');return accountId+':'+epoch;}
  async function persistAccountDek(accountId,epoch,key){assert(key&&key.type==='secret'&&key.algorithm?.name==='AES-GCM'&&key.usages.includes('encrypt')&&key.usages.includes('decrypt')&&!key.extractable,'invalid_nonextractable_dek');const d=await dekDb();return new Promise((resolve,reject)=>{const t=d.transaction('deks','readwrite');t.objectStore('deks').put({accountId,epoch,key,storedAt:Date.now()},dekId(accountId,epoch));t.oncomplete=()=>resolve(true);t.onerror=()=>reject(t.error);});}
  async function loadAccountDek(accountId,epoch){const d=await dekDb();return new Promise((resolve,reject)=>{const t=d.transaction('deks','readonly'),q=t.objectStore('deks').get(dekId(accountId,epoch));q.onsuccess=()=>{const v=q.result;resolve(v&&v.accountId===accountId&&v.epoch===epoch?v.key:null);};q.onerror=()=>reject(q.error);});}
  async function persistAccountDekAndSelfEnvelope(accountId,epoch,key,deviceId,envelope){
    assert(key&&key.type==='secret'&&key.algorithm?.name==='AES-GCM'&&key.usages.includes('encrypt')&&key.usages.includes('decrypt')&&!key.extractable,'invalid_nonextractable_dek');
    assert(typeof deviceId==='string'&&deviceId.length&&typeof envelope==='string'&&envelope.length===172,'invalid_local_self_envelope');
    const d=await dekDb(),dekKey=dekId(accountId,epoch),wrapKey=accountId+':'+epoch+':'+deviceId;
    return new Promise((resolve,reject)=>{const t=d.transaction(['deks','local-wraps'],'readwrite');t.objectStore('deks').put({accountId,epoch,key,storedAt:Date.now()},dekKey);t.objectStore('local-wraps').put({accountId,epoch,deviceId,envelope},wrapKey);t.oncomplete=()=>resolve(true);t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error);});
  }
  async function listAccountDekEpochs(accountId){const d=await dekDb();return new Promise((resolve,reject)=>{const t=d.transaction('deks','readonly'),q=t.objectStore('deks').getAll();q.onsuccess=()=>resolve((q.result||[]).filter(v=>v.accountId===accountId).map(v=>v.epoch).sort((a,b)=>a-b));q.onerror=()=>reject(q.error);});}
  root.RavandE2EEv1=Object.freeze({version:VERSION,createDek,importDek,encryptRecord,decryptRecord,wrapAccountDek,unwrapAccountDek,persistAccountDek,persistAccountDekAndSelfEnvelope,loadAccountDek,listAccountDekEpochs,base64:{encode:b64,decode:unb64}});
})(window);
