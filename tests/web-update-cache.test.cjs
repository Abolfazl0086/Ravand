const fs=require('node:fs');const assert=require('node:assert/strict');
const sw=fs.readFileSync('sw.js','utf8'),manifest=JSON.parse(fs.readFileSync('version.json','utf8')),html=fs.readFileSync('index.html','utf8');
assert.match(sw,/ravand-shell-v66/);assert.match(sw,/request\.mode === 'navigate' \|\| \/\\\\\.\(\?:html\|js\|json\)\//);
assert.match(sw,/fetch\(request, \{cache:'no-store'\}\)/);assert.match(sw,/caches\.delete\(name\)/);
assert.equal(manifest.version,Number(html.match(/name="ravand-version" content="(\\d+)"/)[1]);
assert.equal(manifest.name,html.match(/name="ravand-version-name" content="([^"]+)"/)[1]);
console.log('web update/cache invariants passed');
