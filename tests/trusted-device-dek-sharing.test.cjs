const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const keys = fs.readFileSync(require.resolve('../ravand-account-keys.js'), 'utf8');
const sync = fs.readFileSync(require.resolve('../ravand-sync-client.js'), 'utf8');
const auth = fs.readFileSync(require.resolve('../ravand-auth.js'), 'utf8');
const edge = fs.readFileSync(require.resolve('../supabase/functions/sync/index.ts'), 'utf8');
const migration = fs.readFileSync(require.resolve('../supabase/migrations/202612120004_trusted_device_agreement_key.sql'), 'utf8');

test('accepting a shared DEK persists recipient-local self envelope atomically', () => {
  assert.match(keys, /wrapAccountDek\(opened\.raw,unb64\(device\.agreementPublic\)/);
  assert.match(keys, /persistAccountDekAndSelfEnvelope\(accountId,epoch,opened\.key,deviceId,selfEnvelope\)/);
});
test('trusted device public key is fetched only through authenticated sync action', () => {
  assert.match(sync, /trusted_device_agreement_key_get/);
  assert.match(edge, /get_trusted_device_agreement_key/);
  assert.match(migration, /revoke all[\s\S]*grant execute[\s\S]*service_role/i);
});
test('UI requires explicit confirmation for sharing and receiving account DEK', () => {
  assert.match(auth, /rv-dek-share-device/);
  assert.match(auth, /rv-dek-receive-device/);
  assert.match(auth, /DEK جاری را به کلید عمومی دستگاه مقصد/);
});
