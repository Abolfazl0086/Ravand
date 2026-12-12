const fs=require('node:fs');const assert=require('node:assert/strict');
const sw=fs.readFileSync('sw.js','utf8'),manifest=JSON.parse(fs.readFileSync('version.json','utf8')),html=fs.readFileSync('index.html','utf8');
assert.match(sw,/ravand-shell-v66/);assert.match(sw,/cache:'no-store'/);assert.ok(sw.includes('html?|js|json'));
assert.match(sw,/caches\\.delete\\(name\\)/);
assert.equal(manifest.version,66);assert.equal(manifest.name,'4.23');assert.ok(html.includes('ravand-version" content="66'));assert.ok(html.includes('ravand-version-name" content="4.23'));
console.log('web update/cache invariants passed');
