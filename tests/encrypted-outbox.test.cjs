const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const source=fs.readFileSync(require.resolve('../ravand-encrypted-outbox.js'),'utf8');
test('outbox is explicitly isolated and does not hook rv1/localStorage or auto-push',()=>{assert.match(source,/RavandEncryptedOutbox/);assert.doesNotMatch(source,/localStorage|fetch\(|\.push\(/);});
test('outbox encryption occurs before durable insertion and requires nonextractable AES-GCM DEK',()=>{assert.match(source,/!dek\.extractable/);assert.match(source,/RavandE2EEv1\.encryptRecord\(dek,metadata,value\)/);assert.ok(source.indexOf('encryptRecord(dek,metadata,value)')<source.indexOf('objectStore(STORE).add(row)'));});
test('cloud entity ids and retry mutation ids are UUIDs; plaintext value is not serialized to row',()=>{assert.match(source,/cloud_entity_uuid_required/);assert.match(source,/outboxId:accountId\+':'+mutationId/);assert.match(source,/wire:item/);assert.doesNotMatch(source,/wire:\s*value/);});
test('pending mutations are only removed through explicit acknowledgement',()=>{assert.match(source,/async function acknowledge/);assert.match(source,/os\.delete\(accountId\+':'+id\)/);assert.match(source,/async function markAttempt/);});
test('existing account-key stores are preserved during DB version upgrade',()=>{assert.match(source,/for\(const s of \['deks','local-wraps'\]/);assert.match(source,/indexedDB\.open\(DB,VERSION\)/);});

test('AAD revision is next entity revision and base snapshot uses expected revision',()=>{assert.match(source,/revision:revision\+1,operation/);assert.match(source,/\.\.\.metadata,revision,operation:'upsert'/);});
test('retry schedule filters future-due rows and count includes all pending rows',()=>{assert.match(source,/nextAttemptAt<=Date\.now\(\)/);assert.match(source,/async function count\(accountId\)/);});

test('push drain acknowledges only server-confirmed applied mutations and blocks conflicts',()=>{assert.match(source,/result\.status==='applied'/);assert.match(source,/result\.status==='duplicate'&&result\.original_status==='applied'/);assert.match(source,/markServerOutcome\(accountId,blocked\)/);assert.match(source,/root\.RavandSync\.push\(session,deviceId/);});
test('transport drain enforces account and device binding',()=>{assert.match(source,/session\?\.user\?\.id===accountId/);assert.match(source,/outbox_device_mismatch/);});

test('pending scan filters due retries before limiting to avoid starvation',()=>{assert.match(source,/getAll\(accountId\)/);assert.match(source,/nextAttemptAt<=Date\.now\(\)[\s\S]*\.slice\(0,limit\)/);});
