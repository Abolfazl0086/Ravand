const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const auth = fs.readFileSync(require.resolve('../ravand-auth.js'), 'utf8');

test('account DEK initialization is explicit and not automatic', () => {
  assert.match(auth, /rv-account-dek-init/);
  assert.match(auth, /RavandAccountKeys\.bootstrapFirstDevice\(session,selected,true\)/);
  assert.match(auth, /window\.confirm\(/);
  assert.match(auth, /session\?\.user\?\.is_anonymous/);
  assert.match(auth, /داده‌های کارها و پروژه‌ها را رمزگذاری یا همگام‌سازی نمی‌کند/);
});

test('account DEK action requires a locally held device key for this account', () => {
  assert.match(auth, /filter\(x=>x\.userId===session\.user\.id\)/);
  assert.match(auth, /ids\.includes\(selected\)/);
});
