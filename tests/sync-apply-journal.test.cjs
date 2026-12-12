const fs=require('node:fs');const assert=require('node:assert/strict');
const src=fs.readFileSync('ravand-sync-apply-journal.js','utf8');
assert.match(src,/VERSION=5/);assert.match(src,/sync-apply-journal/);assert.match(src,/sync-entity-revisions/);
assert.match(src,/remoteRevision===current\+1/);assert.match(src,/status:'prepared'/);assert.match(src,/status==='local-applied'/);
assert.match(src,/rs\.put\([\s\S]*revision:row\.remoteRevision/);assert.match(src,/j\.delete\(applyId\)/);
assert.match(src,/ciphertext/);assert.doesNotMatch(src,/localStorage/);
for(const f of ['ravand-encrypted-outbox.js','ravand-cloud-identity-map.js'])assert.match(fs.readFileSync(f,'utf8'),/VERSION=5/);
console.log('sync apply journal static invariants passed');
