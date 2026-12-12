/* Strict E2EE adapter for Ravand's revisioned sync wire contract.
 * No plaintext fallback. The host must durably apply before cursor acknowledgement.
 */
(function(root){
 'use strict';
 const E=root.RavandE2EEv1,S=root.RavandSync;
 const assert=(v,c)=>{if(!v)throw Error(c);};
 const b64=E.base64.encode,unb64=E.base64.decode;
 function pack(envelope){
  const n=unb64(envelope.nonceBase64),c=unb64(envelope.ciphertextBase64);
  assert(n.length===12&&c.length>=16,'invalid_cipher_parts');
  const out=new Uint8Array(n.length+c.length);out.set(n);out.set(c,n.length);return b64(out);
 }
 function unpack(value,version,epoch){
  const b=unb64(value);assert(b.length>=28,'invalid_ciphertext_blob');
  return {protocolVersion:version,suite:'A256GCM',keyEpoch:epoch,nonceBase64:b64(b.slice(0,12)),ciphertextBase64:b64(b.slice(12))};
 }
 async function key(accountId,epoch){
  assert(E&&S,'e2ee_sync_modules_unavailable');
  const k=await E.loadAccountDek(accountId,epoch);assert(k,'account_dek_epoch_missing_'+epoch);return k;
 }
 async function encryptMutation({accountId,epoch,entityType,entityId,operation,expectedRevision,mutationId,payload,basePayload}){
  assert(typeof accountId==='string'&&accountId.length,'invalid_account_id');
  assert(Number.isInteger(epoch)&&epoch>0&&Number.isInteger(expectedRevision)&&expectedRevision>=0,'invalid_revision_or_epoch');
  assert(typeof entityType==='string'&&/^[a-z][a-z0-9_]{0,63}$/.test(entityType),'invalid_entity_type');
  assert(typeof entityId==='string'&&entityId.length,'invalid_entity_id');
  assert(['upsert','delete','restore'].includes(operation),'invalid_operation');
  assert(typeof mutationId==='string'&&mutationId.length,'mutation_id_required');
  if(operation!=='delete')assert(payload!==undefined&&payload!==null,'payload_required');
  if(expectedRevision>0)assert(basePayload!==undefined&&basePayload!==null,'base_snapshot_required_for_conflict_safe_encryption');
  const dek=await key(accountId,epoch),nextRev=expectedRevision+1;
  const meta={accountId,entityType,entityId,revision:nextRev,operation,keyEpoch:epoch};
  const encrypted=await E.encryptRecord(dek,meta,operation==='delete'?{tombstone:true}:payload);
  const m={mutationId,entityType,entityId,operation,expectedRevision,encryptedPayloadBase64:pack(encrypted),encryptionVersion:1,keyEpoch:epoch};
  if(expectedRevision>0&&basePayload!==undefined){
   const base=await E.encryptRecord(dek,{...meta,revision:expectedRevision},basePayload);
   m.baseEncryptedPayloadBase64=pack(base);m.baseEncryptionVersion=1;m.baseKeyEpoch=epoch;
  }
  return m;
 }
 async function decryptChange(accountId,change){
  const epoch=Number(change.key_epoch??change.keyEpoch),version=Number(change.encryption_version??change.encryptionVersion);
  assert(Number.isInteger(epoch)&&epoch>0&&version===1,'unsupported_or_missing_encryption_metadata');
  const seq=change.revision,revision=typeof seq==='string'?Number(seq):seq;
  assert(Number.isSafeInteger(revision)&&revision>=1,'invalid_change_revision');
  const type=change.entity_type??change.entityType,id=change.entity_id??change.entityId,op=change.operation;
  const cipher=change.encrypted_payload_base64??change.encryptedPayloadBase64;
  assert(typeof cipher==='string'&&cipher.length,'plaintext_or_missing_ciphertext_rejected');
  const dek=await key(accountId,epoch);
  const value=await E.decryptRecord(dek,{accountId,entityType:type,entityId:id,revision,operation:op,keyEpoch:epoch},unpack(cipher,version,epoch));
  return {...change,decryptedPayload:value};
 }
 async function decryptPage(accountId,page){
  assert(page&&Array.isArray(page.changes),'invalid_sync_page');
  const out=[];
  for(const c of page.changes)out.push(await decryptChange(accountId,c));
  return out;
 }
 async function applyPageAndAck({session,deviceId,accountId,page,durableApply}){
  assert(typeof durableApply==='function','durable_apply_callback_required');
  const records=await decryptPage(accountId,page);
  // Callback must resolve only after the local transaction is committed.
  await durableApply(records);
  const cursor=page.next_cursor??page.nextCursor;
  assert(cursor!==undefined&&cursor!==null,'page_cursor_missing');
  return await S.ack(session,deviceId,String(cursor));
 }
 root.RavandE2EESync=Object.freeze({encryptMutation,decryptChange,decryptPage,applyPageAndAck});
})(window);
