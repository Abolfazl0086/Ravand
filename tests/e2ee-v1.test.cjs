const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const { TextEncoder, TextDecoder } = require('node:util');

function loadE2EE() {
  const window = {};
  const context = { window, crypto: webcrypto, btoa, atob, TextEncoder, TextDecoder, Uint8Array, JSON, Error, Math };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'ravand-e2ee-v1.js'), 'utf8'), context);
  return window.RavandE2EEv1;
}

test('AES-GCM record roundtrip and AAD binds account/entity/revision/operation/epoch', async () => {
  const e = loadE2EE(), created = await e.createDek();
  const meta = { accountId:'acct-a', entityType:'task', entityId:'00000000-0000-4000-8000-000000000001', revision:4, operation:'upsert', keyEpoch:1 };
  const payload = { title:'encrypted task', done:false };
  const envelope = await e.encryptRecord(created.key, meta, payload);
  assert.deepEqual(JSON.parse(JSON.stringify(await e.decryptRecord(created.key, meta, envelope))), payload);
  await assert.rejects(e.decryptRecord(created.key, {...meta, entityId:'00000000-0000-4000-8000-000000000002'}, envelope));
  await assert.rejects(e.decryptRecord(created.key, {...meta, revision:5}, envelope));
  created.rawForWrapping.fill(0);
});

test('X25519/HKDF/AES-GCM DEK envelope roundtrip and context binding', async () => {
  const e = loadE2EE(), created = await e.createDek();
  const recipient = await webcrypto.subtle.generateKey({name:'X25519'}, true, ['deriveBits']);
  const pub = new Uint8Array(await webcrypto.subtle.exportKey('raw', recipient.publicKey));
  const meta = {accountId:'acct-a',epoch:7,senderDeviceId:'sender-device',targetDeviceId:'recipient-device'};
  const envelope = await e.wrapAccountDek(created.rawForWrapping, pub, meta);
  assert.equal(envelope.length,172); // 128 bytes base64
  const opened = await e.unwrapAccountDek(envelope, recipient.privateKey, meta);
  assert.deepEqual(Array.from(opened.raw), Array.from(created.rawForWrapping));
  await assert.rejects(e.unwrapAccountDek(envelope, recipient.privateKey, {...meta,targetDeviceId:'other-device'}));
  opened.raw.fill(0); created.rawForWrapping.fill(0);
});
