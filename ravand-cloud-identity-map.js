/* Ravand encrypted durable outbox v1.
 * Opt-in primitive only: no rv1 hooks, uploads, or sync activation.
 * Persisted records contain ciphertext and routing/revision metadata, never domain plaintext.
 */
(function(root){
 'use strict';
 const DB='ravand-e2ee-v1',VERSION=4,STORE='sync-outbox',IDENTITIES='cloud-identities';
 const assert=(v,c)=>{if(!v)throw Error(c);};
 const uuid=()=>crypto.randomUUID();
 const validUuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
 const enc=new TextEncoder();
 const b64=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes)));
 function openDb(){return new Promise((resolve,reject)=>{const r=indexedDB.open(DB,VERSION);r.onupgradeneeded=()=>{const d=r.result;for(const s of ['deks','local-wraps'])if(!d.objectStoreNames.contains(s))d.createObjectStore(s);if(!d.objectStoreNames.contains(STORE)){const os=d.createObjectStore(STORE,{keyPath:'outboxId'});os.createIndex('byAccount','accountId',{unique:false});os.createIndex('byAccountStatus','accountStatus',{unique:false});}if(!d.objectStoreNames.contains(IDENTITIES)){const ids=d.createObjectStore(IDENTITIES,{keyPath:'localKey'});ids.createIndex('byCloudId','cloudId',{unique:true});ids.createIndex('byAccountType','accountTypeKey',{unique:false});}};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('outbox_db_upgrade_blocked'));});}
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
 async function markServerOutcome(accountId,outcomes){assert(validUuid(accountId)&&Array.isArray(outcomes)&&outcomes.length<=100,'invalid_outcome_list');const d=await openDb(),tx=d.transaction(STORE,'readwrite'),os=tx.objectStore(STORE);for(const outcome of outcomes){assert(validUuid(outcome.mutationId)&&['conflict','rejected','deferred'].includes(outcome.status),'invalid_terminal_outcome');const q=os.get(accountId+':'+outcome.mutationId);q.onsuccess=()=>{const row=q.result;if(row&&row.accountId===accountId){row.accountStatus='blocked';row.serverStatus=outcome.status;row.serverError=String(outcome.error||outcome.status).slice(0,100);row.lastOutcomeAt=Date.now();os.put(row);}};}await txDone(tx);d.close();return outcomes.length;}
 async function acknowledge(accountId,mutationIds){assert(validUuid(accountId)&&Array.isArray(mutationIds)&&mutationIds.length<=100,'invalid_ack_list');const d=await openDb(),tx=d.transaction(STORE,'readwrite'),os=tx.objectStore(STORE);for(const id of mutationIds){assert(validUuid(id),'invalid_mutation_id');os.delete(accountId+':'+id);}await txDone(tx);d.close();return mutationIds.length;}
 async function count(accountId){assert(validUuid(accountId),'invalid_account_id');const d=await openDb();const tx=d.transaction(STORE,'readonly'),q=tx.objectStore(STORE).index('byAccount').getAll(accountId);const rows=await new Promise((res,rej)=>{q.onsuccess=()=>res(q.result||[]);q.onerror=()=>rej(q.error)});d.close();return rows.filter(x=>x.accountStatus==='pending').length;}
 async function pushPending(session,accountId,deviceId,limit=50){assert(session?.user?.id===accountId,'session_account_mismatch');assert(root.RavandSync&&typeof root.RavandSync.push==='function','sync_transport_unavailable');assert(validUuid(deviceId)&&Number.isInteger(limit)&&limit>=1&&limit<=100,'invalid_push_parameters');const rows=await pending(accountId,limit);if(!rows.length)return {sent:0,acknowledged:0,blocked:0,results:[]};assert(rows.every(r=>r.deviceId===deviceId),'outbox_device_mismatch');const ids=rows.map(r=>r.mutationId);await markAttempt(accountId,ids,Date.now()+5000);const response=await root.RavandSync.push(session,deviceId,rows.map(r=>r.wire));const results=Array.isArray(response?.results)?response.results:[];const accepted=[],blocked=[];for(const result of results){const id=result?.mutation_id;if(!ids.includes(id))continue;if(result.status==='applied'||(result.status==='duplicate'&&result.original_status==='applied'))accepted.push(id);else if(['conflict','rejected','deferred'].includes(result.status))blocked.push({mutationId:id,status:result.status,error:result.error||result.original_status});}if(accepted.length)await acknowledge(accountId,accepted);if(blocked.length)await markServerOutcome(accountId,blocked);return {sent:rows.length,acknowledged:accepted.length,blocked:blocked.length,results};}
 root.RavandEncryptedOutbox=Object.freeze({version:1,enqueue,pending,markAttempt,markServerOutcome,acknowledge,pushPending,count});
})(window);
