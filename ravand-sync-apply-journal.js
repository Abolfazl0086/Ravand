/* Ravand inbound apply journal + per-entity revision ledger v1.
 * Persist only encrypted canonical records and routing metadata. The caller must
 * make its local rv1 apply idempotent; localStorage and IndexedDB cannot commit atomically.
 */
(function(root){
 'use strict';
 const DB='ravand-e2ee-v1',VERSION=5,JOURNAL='sync-apply-journal',REVISIONS='sync-entity-revisions';
 const assert=(v,c)=>{if(!v)throw Error(c);};
 const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
 const entity=v=>{assert(typeof v==='string'&&/^[a-z][a-z0-9_-]{0,63}$/.test(v),'invalid_entity_type');return v;};
 const cloud=v=>{assert(uuid(v),'invalid_cloud_entity_id');return v;};
 const revision=v=>{assert(Number.isSafeInteger(v)&&v>=1,'invalid_remote_revision');return v;};
 const revKey=(accountId,entityType,entityId)=>JSON.stringify([accountId,entityType,entityId]);
 function openDb(){return new Promise((resolve,reject)=>{const r=indexedDB.open(DB,VERSION);r.onupgradeneeded=()=>{const d=r.result;if(!d.objectStoreNames.contains('deks'))d.createObjectStore('deks');if(!d.objectStoreNames.contains('local-wraps'))d.createObjectStore('local-wraps');if(!d.objectStoreNames.contains('sync-outbox')){const o=d.createObjectStore('sync-outbox',{keyPath:'outboxId'});o.createIndex('byAccount','accountId',{unique:false});o.createIndex('byAccountStatus','accountStatus',{unique:false});}if(!d.objectStoreNames.contains('cloud-identities')){const o=d.createObjectStore('cloud-identities',{keyPath:'localKey'});o.createIndex('byCloudId','cloudId',{unique:true});o.createIndex('byAccountType','accountTypeKey',{unique:false});}if(!d.objectStoreNames.contains(JOURNAL)){const o=d.createObjectStore(JOURNAL,{keyPath:'applyId'});o.createIndex('byAccountStatus','accountStatusKey',{unique:false});o.createIndex('byEntity','entityKey',{unique:false});}if(!d.objectStoreNames.contains(REVISIONS)){const o=d.createObjectStore(REVISIONS,{keyPath:'revisionKey'});o.createIndex('byAccount','accountId',{unique:false});}};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('sync_journal_db_upgrade_blocked'));});}
 function done(tx){return new Promise((res,rej)=>{tx.oncomplete=()=>res();tx.onerror=()=>rej(tx.error);tx.onabort=()=>rej(tx.error||Error('transaction_aborted'));});}
 function read(req){return new Promise((res,rej)=>{req.onsuccess=()=>res(req.result||null);req.onerror=()=>rej(req.error);});}
 async function prepare({accountId,entityType,entityId,localId,remoteRevision,operation,ciphertext,cursor=null,applyId=crypto.randomUUID()}){
  assert(uuid(accountId)&&uuid(applyId),'invalid_apply_identity');entityType=entity(entityType);entityId=cloud(entityId);remoteRevision=revision(remoteRevision);assert(['upsert','delete','restore'].includes(operation),'invalid_apply_operation');assert(typeof ciphertext==='string'&&ciphertext.length>0&&ciphertext.length<=2000000,'encrypted_record_required');
  const d=await openDb(),tx=d.transaction([JOURNAL,REVISIONS],'readwrite'),j=tx.objectStore(JOURNAL),rs=tx.objectStore(REVISIONS),rk=revKey(accountId,entityType,entityId),existing=await read(j.get(applyId)),state=await read(rs.get(rk));
  if(existing){assert(existing.accountId===accountId&&existing.entityId===entityId&&existing.remoteRevision===remoteRevision,'apply_id_reuse_conflict');await done(tx);d.close();return existing;}
  const current=state?.revision||0;assert(remoteRevision===current+1,'remote_revision_gap_or_duplicate');
  const row={applyId,accountId,entityType,entityId,localId:localId??null,revisionKey:rk,remoteRevision,operation,ciphertext,cursor:cursor==null?null:String(cursor),status:'prepared',accountStatusKey:accountId+':prepared',entityKey:rk,createdAt:Date.now(),updatedAt:Date.now()};
  j.add(row);await done(tx);d.close();return row;
 }
 async function markLocalApplied(applyId){assert(uuid(applyId),'invalid_apply_id');const d=await openDb(),tx=d.transaction(JOURNAL,'readwrite'),os=tx.objectStore(JOURNAL),row=await read(os.get(applyId));assert(row,'apply_journal_entry_missing');row.status='local-applied';row.accountStatusKey=row.accountId+':local-applied';row.updatedAt=Date.now();os.put(row);await done(tx);d.close();return row;}
 async function finalize(applyId){assert(uuid(applyId),'invalid_apply_id');const d=await openDb(),tx=d.transaction([JOURNAL,REVISIONS],'readwrite'),j=tx.objectStore(JOURNAL),rs=tx.objectStore(REVISIONS),row=await read(j.get(applyId));assert(row&&row.status==='local-applied','local_apply_not_confirmed');const prior=await read(rs.get(row.revisionKey));assert((prior?.revision||0)+1===row.remoteRevision,'revision_finalize_conflict');rs.put({revisionKey:row.revisionKey,accountId:row.accountId,entityType:row.entityType,entityId:row.entityId,revision:row.remoteRevision,updatedAt:Date.now()});j.delete(applyId);await done(tx);d.close();return row.remoteRevision;}
 async function recoverable(accountId,limit=100){assert(uuid(accountId)&&Number.isInteger(limit)&&limit>=1&&limit<=500,'invalid_recovery_query');const d=await openDb(),tx=d.transaction(JOURNAL,'readonly'),q=tx.objectStore(JOURNAL).index('byAccountStatus').getAll(IDBKeyRange.bound(accountId+':',accountId+':\\uffff'));const rows=await read(q);await done(tx);d.close();return rows.slice(0,limit);}
 async function getRevision(accountId,entityType,entityId){assert(uuid(accountId),'invalid_account_id');entityType=entity(entityType);entityId=cloud(entityId);const d=await openDb(),tx=d.transaction(REVISIONS,'readonly'),q=tx.objectStore(REVISIONS).get(revKey(accountId,entityType,entityId)),row=await read(q);await done(tx);d.close();return row?.revision||0;}
 root.RavandSyncApplyJournal=Object.freeze({version:1,prepare,markLocalApplied,finalize,recoverable,getRevision});
})(window);
