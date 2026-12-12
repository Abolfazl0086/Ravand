/* Ravand encrypted durable outbox v1.
 * Opt-in primitive only: no rv1 hooks, uploads, or sync activation.
 * Persisted records contain ciphertext and routing/revision metadata, never domain plaintext.
 */
(function(root){
 'use strict';
 const DB='ravand-e2ee-v1',VERSION=3,STORE='sync-outbox';
 const assert=(v,c)=>{if(!v)throw Error(c);};
 const uuid=()=>crypto.randomUUID();
 const validUuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
 const enc=new TextEncoder();
 const b64=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes)));
 function openDb(){return new Promise((resolve,reject)=>{const r=indexedDB.open(DB,VERSION);r.onupgradeneeded=()=>{const d=r.result;for(const s of ['deks','local-wraps'])if(!d.objectStoreNames.contains(s))d.createObjectStore(s);if(!d.objectStoreNames.contains(STORE)){const os=d.createObjectStore(STORE,{keyPath:'outboxId'});os.createIndex('byAccount','accountId',{unique:false});os.createIndex('byAccountStatus','accountStatus',{unique:false});}};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('outbox_db_upgrade_blocked'));});}
 function txDone(tx){return new Promise((res,rej)=>{tx.oncomplete=()=>res();tx.onerror=()=>rej(tx.error);tx.onabort=()=>rej(tx.error||Error('transaction_aborted'));});}
 function entity(v){assert(typeof v==='string'&&v.length<=80&&/^[a-z][a-z0-9_-]*$/.test(v),'invalid_entity_type');return v;}
 function cloudId(v){assert(validUuid(v),'cloud_entity_uuid_required');return v;}
 async function enqueue({accountId,deviceId,dek,epoch,entityType,entityId,revision,operation,value,baseValue=null,mutationId=uuid()}){
  assert(validUuid(accountId)&&validUuid(deviceId)&&validUuid(mutationId),'invalid_outbox_identity');
  assert(dek&&dek.type==='secret'&&dek.algorithm?.name==='AES-GCM'&&!dek.extractable,'nonextractable_account_dek_required');
  assert(Number.isInteger(epoch)&&epoch>0&&Number.isSafeInteger(revision)&&revision>=0,'invalid_revision_or_epoch');
  entityType=entity(entityType);entityId=cloudId(entityId);
  assert(['upsert','delete','restore'].includes(operation),'invalid_operation');
  assert(revision===0?baseValue===null:baseValue!==null,'base_snapshot_required_for_revision');
  const metadata={accountId,entityType,entityId,revision:revision+1,operation,keyEpoch:epoch};
  const encrypted=await root.RavandE2EEv1.encryptRecord(dek,metadata,value);
  const encryptedPayloadBase64=b64(enc.encode(JSON.stringify(encrypted)));
  const item={mutationId,entityType,entityId,operation,expectedRevision:revision,encryptionVersion:1,keyEpoch:epoch,encryptedPayloadBase64};
  if(revision>0){const base=await root.RavandE2EEv1.encryptRecord(dek,{...metadata,revision,operation:'upsert'},baseValue);item.baseEncryptedPayloadBase64=b64(enc.encode(JSON.stringify(base)));item.baseEncryptionVersion=1;item.baseKeyEpoch=epoch;}
  const row={outboxId:accountId+':'+mutationId,accountId,deviceId,mutationId,accountStatus:'pending',attempts:0,createdAt:Date.now(),nextAttemptAt:0,wire:item};
  const d=await openDb();const tx=d.transaction(STORE,'readwrite');tx.objectStore(STORE).add(row);await txDone(tx);d.close();return {mutationId,outboxId:row.outboxId};
 }
 async function pending(accountId,limit=50){assert(validUuid(accountId)&&Number.isInteger(limit)&&limit>=1&&limit<=100,'invalid_outbox_query');const d=await openDb();const tx=d.transaction(STORE,'readonly'),q=tx.objectStore(STORE).index('byAccount').getAll(accountId,limit);const rows=await new Promise((res,rej)=>{q.onsuccess=()=>res(q.result||[]);q.onerror=()=>rej(q.error)});d.close();return rows.filter(x=>x.accountStatus==='pending'&&x.nextAttemptAt<=Date.now()).sort((a,b)=>a.createdAt-b.createdAt).slice(0,limit);}
 async function markAttempt(accountId,mutationIds,nextAttemptAt=0){assert(validUuid(accountId)&&Array.isArray(mutationIds)&&mutationIds.length<=100,'invalid_attempt_update');const d=await openDb(),tx=d.transaction(STORE,'readwrite'),os=tx.objectStore(STORE);for(const id of mutationIds){const key=accountId+':'+id;const q=os.get(key);q.onsuccess=()=>{const row=q.result;if(row&&row.accountId===accountId&&row.accountStatus==='pending'){row.attempts++;row.nextAttemptAt=nextAttemptAt;os.put(row);}};}await txDone(tx);d.close();}
 async function acknowledge(accountId,mutationIds){assert(validUuid(accountId)&&Array.isArray(mutationIds)&&mutationIds.length<=100,'invalid_ack_list');const d=await openDb(),tx=d.transaction(STORE,'readwrite'),os=tx.objectStore(STORE);for(const id of mutationIds){assert(validUuid(id),'invalid_mutation_id');os.delete(accountId+':'+id);}await txDone(tx);d.close();return mutationIds.length;}
 async function count(accountId){assert(validUuid(accountId),'invalid_account_id');const d=await openDb();const tx=d.transaction(STORE,'readonly'),q=tx.objectStore(STORE).index('byAccount').getAll(accountId);const rows=await new Promise((res,rej)=>{q.onsuccess=()=>res(q.result||[]);q.onerror=()=>rej(q.error)});d.close();return rows.filter(x=>x.accountStatus==='pending').length;}
 root.RavandEncryptedOutbox=Object.freeze({version:1,enqueue,pending,markAttempt,acknowledge,count});
})(window);
