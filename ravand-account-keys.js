/* Ravand account DEK lifecycle coordinator v1.
 * Explicitly gated; does not auto-enable sync or trust devices.
 */
(function(root){
 'use strict';
 const b64=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes)));
 const unb64=s=>{if(typeof s!=='string'||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(s))throw Error('invalid_base64');return Uint8Array.from(atob(s),c=>c.charCodeAt(0));};
 const assert=(v,c)=>{if(!v)throw Error(c);};
 function db(){return new Promise((resolve,reject)=>{const r=indexedDB.open('ravand-e2ee-v1',2);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains('deks'))r.result.createObjectStore('deks');if(!r.result.objectStoreNames.contains('local-wraps'))r.result.createObjectStore('local-wraps');};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
 async function saveSelfWrap(accountId,epoch,deviceId,envelope){const d=await db(),k=accountId+':'+epoch+':'+deviceId;return new Promise((res,rej)=>{const t=d.transaction('local-wraps','readwrite');t.objectStore('local-wraps').put({accountId,epoch,deviceId,envelope},k);t.oncomplete=()=>res();t.onerror=()=>rej(t.error);});}
 async function getSelfWrap(accountId,epoch,deviceId){const d=await db(),k=accountId+':'+epoch+':'+deviceId;return new Promise((res,rej)=>{const t=d.transaction('local-wraps','readonly'),q=t.objectStore('local-wraps').get(k);q.onsuccess=()=>res(q.result||null);q.onerror=()=>rej(q.error);});}
 function requireModules(){assert(root.RavandE2EEv1&&root.RavandSync&&root.RavandDevice,'e2ee_modules_unavailable');}
 async function localDevice(accountId,deviceId){const all=await root.RavandDevice.all();const d=all.find(x=>x.deviceId===deviceId&&x.userId===accountId);assert(d&&d.agreementPrivate&&d.agreementPublic,'local_device_key_not_found');return d;}
 async function bootstrapFirstDevice(session,deviceId,explicitFirstDeviceConfirmation){
  requireModules();assert(session?.user?.id&&!session.user.is_anonymous,'registered_account_required');
  assert(explicitFirstDeviceConfirmation===true,'first_device_confirmation_required');
  const accountId=session.user.id,device=await localDevice(accountId,deviceId);
  const epochInfo=await root.RavandSync.getAccountKeyEpoch(session,deviceId);
  const currentEpoch=epochInfo?.current_epoch??null;
  if(currentEpoch!==null&&currentEpoch>1)throw Error('account_already_rotated; use_current_epoch_enrollment');
  const existing=await root.RavandE2EEv1.loadAccountDek(accountId,1);
  const existingWrap=await getSelfWrap(accountId,1,deviceId);
  if(existing&&existingWrap){
   if(currentEpoch===null)await root.RavandSync.setAccountKeyEpoch(session,deviceId,1);
   return {initialized:false,epoch:1,reason:'local_epoch_key_exists'};
  }
  if(existing&&!existingWrap)throw Error('local_dek_key_missing_self_envelope; cannot_export_nonextractable_key');
  if(existingWrap&&!existing){
   const restored=await root.RavandE2EEv1.unwrapAccountDek(existingWrap.envelope,device.agreementPrivate,{accountId,epoch:1,senderDeviceId:deviceId,targetDeviceId:deviceId});
   try{
    await root.RavandE2EEv1.persistAccountDek(accountId,1,restored.key);
    if(currentEpoch===null)await root.RavandSync.setAccountKeyEpoch(session,deviceId,1);
    return {initialized:false,epoch:1,restoredFromLocalSelfEnvelope:true};
   }finally{restored.raw.fill(0);}
  }
  if(currentEpoch!==null)throw Error('server_epoch_exists_but_local_dek_missing; recovery_required');
  const created=await root.RavandE2EEv1.createDek();
  try{
   const selfEnvelope=await root.RavandE2EEv1.wrapAccountDek(created.rawForWrapping,unb64(device.agreementPublic),{accountId,epoch:1,senderDeviceId:deviceId,targetDeviceId:deviceId});
   await root.RavandE2EEv1.persistAccountDekAndSelfEnvelope(accountId,1,created.key,deviceId,selfEnvelope);
   await root.RavandSync.setAccountKeyEpoch(session,deviceId,1);
   return {initialized:true,epoch:1,selfEnvelopeStored:true};
  }finally{created.rawForWrapping.fill(0);}
 }
 async function shareEpochWithApprovedDevice(session,sourceDeviceId,targetDeviceId,targetAgreementPublicBase64,epoch,explicitlyApproved){
  requireModules();assert(explicitlyApproved===true,'target_device_approval_required');
  assert(session?.user?.id&&!session.user.is_anonymous,'registered_account_required');
  assert(typeof targetDeviceId==='string'&&targetDeviceId.length>0&&targetDeviceId!==sourceDeviceId,'invalid_target_device');
  assert(Number.isInteger(epoch)&&epoch>=1,'invalid_epoch');
  const accountId=session.user.id,source=await localDevice(accountId,sourceDeviceId);
  const current=await root.RavandSync.getAccountKeyEpoch(session,sourceDeviceId);
  assert(current?.current_epoch===epoch,'requested_epoch_is_not_current');
  const localWrap=await getSelfWrap(accountId,epoch,sourceDeviceId);
  assert(localWrap?.envelope,'local_self_envelope_missing; key recovery required');
  const opened=await root.RavandE2EEv1.unwrapAccountDek(localWrap.envelope,source.agreementPrivate,{accountId,epoch,senderDeviceId:sourceDeviceId,targetDeviceId:sourceDeviceId});
  try{
   const envelope=await root.RavandE2EEv1.wrapAccountDek(opened.raw,unb64(targetAgreementPublicBase64),{accountId,epoch,senderDeviceId:sourceDeviceId,targetDeviceId});
   return await root.RavandSync.putAccountKeyEnvelope(session,sourceDeviceId,{targetDeviceId,epoch,envelopeVersion:1,algorithmSuiteVersion:1,encryptedDekEnvelopeBase64:envelope});
  }finally{opened.raw.fill(0);}
 }
 async function acceptEnvelope(session,deviceId,record){
  requireModules();assert(session?.user?.id&&!session.user.is_anonymous,'registered_account_required');
  const epoch=record?.epoch, senderDeviceId=record?.senderDeviceId||record?.sender_device_id;
  const envelope=record?.encryptedDekEnvelopeBase64||record?.encrypted_dek_envelope_base64;
  assert(Number.isInteger(epoch)&&epoch>=1&&typeof senderDeviceId==='string'&&typeof envelope==='string','invalid_account_envelope_record');
  const accountId=session.user.id,device=await localDevice(accountId,deviceId);
  const opened=await root.RavandE2EEv1.unwrapAccountDek(envelope,device.agreementPrivate,{accountId,epoch,senderDeviceId,targetDeviceId:deviceId});
  try{
   const selfEnvelope=await root.RavandE2EEv1.wrapAccountDek(opened.raw,unb64(device.agreementPublic),{accountId,epoch,senderDeviceId:deviceId,targetDeviceId:deviceId});
   await root.RavandE2EEv1.persistAccountDekAndSelfEnvelope(accountId,epoch,opened.key,deviceId,selfEnvelope);
   return {accepted:true,epoch,selfEnvelopeStored:true};
  }finally{opened.raw.fill(0);}
 }
 async function receiveLatestEnvelope(session,deviceId){
  requireModules();assert(session?.user?.id&&!session.user.is_anonymous,'registered_account_required');
  const authority=await root.RavandSync.getAccountKeyEpoch(session,deviceId);
  const epoch=Number(authority?.current_epoch);
  assert(Number.isInteger(epoch)&&epoch>=1,'account_key_epoch_not_initialized');
  const result=await root.RavandSync.getAccountKeyEnvelopes(session,deviceId,epoch);
  const items=Array.isArray(result?.envelopes)?result.envelopes:[];
  assert(items.length>0,'no_envelope_for_authoritative_epoch');
  const latest=items[0];
  const existing=await root.RavandE2EEv1.loadAccountDek(session.user.id,epoch);
  if(existing)return {accepted:false,alreadyPresent:true,epoch};
  const accepted=await acceptEnvelope(session,deviceId,latest);
  return {...accepted,senderDeviceId:latest.sender_device_id||latest.senderDeviceId};
 }
 root.RavandAccountKeys=Object.freeze({bootstrapFirstDevice,shareEpochWithApprovedDevice,acceptEnvelope,receiveLatestEnvelope});
})(window);
