const fs=require('node:fs');const assert=require('node:assert/strict');
const s=fs.readFileSync('ravand-auth.js','utf8');
assert.match(s,/const e=email\(\)\|\|pendingEmail/);
assert.match(s,/client\.auth\.resend\(\{type:'email_change',email:e\}\)/);
assert.match(s,/pendingEmail=e/);
assert.match(s,/provisioned\?'ok':'error'/);
assert.match(s,/client\.auth\.signInWithOtp\(\{email:e,options:/);
console.log('OTP resend/provisioning static invariants passed');
