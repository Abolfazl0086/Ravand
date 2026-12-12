(function(){
'use strict';
const endpoint='https://yubzeruocbthzrgnenqh.supabase.co/functions/v1/sync';
const anon='sb_publishable_S39Y292pmmI2gZNCqvWZkg_s7qO2t5s';
const protocolVersion=1;
function uuid(){return crypto.randomUUID()}
async function request(session,body){
 if(!session?.access_token)throw Error('برای همگام‌سازی باید وارد حساب شده باشی.');
 const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','apikey':anon,'Authorization':'Bearer '+session.access_token},body:JSON.stringify(body)});
 let data;try{data=await r.json()}catch{throw Error('پاسخ Sync نامعتبر بود.')}
 if(!r.ok)throw Error(data.error||('Sync HTTP '+r.status));return data;
}
function device(id){if(typeof id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))throw Error('شناسه دستگاه معتبر نیست.');return id}
async function push(session,deviceId,changes,batchId=uuid()){
 device(deviceId);if(!Array.isArray(changes)||changes.length<1||changes.length>100)throw Error('Batch باید بین ۱ تا ۱۰۰ mutation داشته باشد.');
 return request(session,{action:'push',deviceId,batchId,protocolVersion,changes});
}
async function pull(session,deviceId,cursor='0',upperBound=null,limit=200){
 device(deviceId);if(!/^(0|[1-9][0-9]{0,18})$/.test(String(cursor)))throw Error('Cursor نامعتبر است.');
 if(upperBound!==null&&!/^(0|[1-9][0-9]{0,18})$/.test(String(upperBound)))throw Error('Upper bound نامعتبر است.');
 if(!Number.isInteger(limit)||limit<1||limit>200)throw Error('Limit باید بین ۱ تا ۲۰۰ باشد.');
 return request(session,{action:'pull',deviceId,cursor:String(cursor),upperBound:upperBound===null?null:String(upperBound),limit});
}
async function ack(session,deviceId,cursor){device(deviceId);if(!/^(0|[1-9][0-9]{0,18})$/.test(String(cursor)))throw Error('Cursor نامعتبر است.');return request(session,{action:'ack',deviceId,cursor:String(cursor)})}
async function conflicts(session,deviceId,limit=50,afterCreatedAt=null,afterId=null){device(deviceId);if(!Number.isInteger(limit)||limit<1||limit>100)throw Error('Limit نامعتبر است.');if((afterCreatedAt==null)!==(afterId==null))throw Error('Conflict cursor باید جفتی ارسال شود.');return request(session,{action:'conflicts_list',deviceId,limit,afterCreatedAt,afterId})}
async function resolveConflict(session,deviceId,{conflictId,resolutionId,strategy,mergedPayload=null,mergedEncryptedPayloadBase64=null,mergedEncryptionVersion=null,mergedKeyEpoch=null,mergedOperation=null}){
 device(deviceId);if(!['keep_server','keep_client','merged'].includes(strategy))throw Error('راهبرد حل تعارض نامعتبر است.');
 if(strategy==='merged'&&mergedPayload==null&&mergedEncryptedPayloadBase64==null)throw Error('برای merged باید payload ادغام‌شده ارائه شود.');
 return request(session,{action:'conflict_resolve',deviceId,conflictId,resolutionId,strategy,mergedPayload,mergedEncryptedPayloadBase64,mergedEncryptionVersion,mergedKeyEpoch,mergedOperation});
}
async function getEnvelopes(session,deviceId,limit=100,afterId=null){device(deviceId);if(!Number.isInteger(limit)||limit<1||limit>200)throw Error('Limit نامعتبر است.');return request(session,{action:'envelopes_get',deviceId,limit,afterId});}
async function putEnvelope(session,deviceId,{targetDeviceId,attachmentId,keyEpoch,envelopeVersion,algorithmSuiteVersion,encryptedKeyEnvelopeBase64}){device(deviceId);if(typeof encryptedKeyEnvelopeBase64!=='string'||encryptedKeyEnvelopeBase64.length>21848)throw Error('Envelope نامعتبر یا بیش از حد بزرگ است.');return request(session,{action:'envelope_put',deviceId,targetDeviceId,attachmentId,keyEpoch,envelopeVersion,algorithmSuiteVersion,encryptedKeyEnvelopeBase64});}
async function getTrustedDeviceAgreementKey(session,deviceId,targetDeviceId){device(deviceId);device(targetDeviceId);return request(session,{action:'trusted_device_agreement_key_get',deviceId,targetDeviceId});}
async function getAccountKeyEpoch(session,deviceId){device(deviceId);return request(session,{action:'account_epoch_get',deviceId});}
async function setAccountKeyEpoch(session,deviceId,epoch){device(deviceId);if(!Number.isInteger(epoch)||epoch<1)throw Error('Epoch نامعتبر است.');return request(session,{action:'account_epoch_set',deviceId,epoch});}
async function getAccountKeyEnvelopes(session,deviceId,epoch=null){device(deviceId);if(epoch!==null&&(!Number.isInteger(epoch)||epoch<1))throw Error('Epoch نامعتبر است.');return request(session,{action:'account_envelopes_get',deviceId,epoch});}
async function putAccountKeyEnvelope(session,deviceId,{targetDeviceId,epoch,envelopeVersion=1,algorithmSuiteVersion=1,encryptedDekEnvelopeBase64}){device(deviceId);device(targetDeviceId);if(deviceId===targetDeviceId)throw Error('دستگاه فرستنده و گیرنده باید متفاوت باشند.');if(!Number.isInteger(epoch)||epoch<1||envelopeVersion!==1||algorithmSuiteVersion!==1||typeof encryptedDekEnvelopeBase64!=='string'||encryptedDekEnvelopeBase64.length!==172)throw Error('Account DEK envelope v1 نامعتبر است.');return request(session,{action:'account_envelope_put',deviceId,targetDeviceId,epoch,envelopeVersion,algorithmSuiteVersion,encryptedDekEnvelopeBase64});}
window.RavandSync={protocolVersion,push,pull,ack,conflicts,resolveConflict,getEnvelopes,putEnvelope,getAccountKeyEnvelopes,putAccountKeyEnvelope,getAccountKeyEpoch,setAccountKeyEpoch};
})();