(function(){
'use strict';
const endpoint='https://yubzeruocbthzrgnenqh.supabase.co/functions/v1/sync';
const anon='sb_publishable_S39Y292pmmI2gZNCqvWZkg_s7qO2t5s';
const protocolVersion=1;
function uuid(){return crypto.randomUUID()}
async function request(session,body){
 if(!session?.access_token)throw Error('برای همگام‌سازی باید وارد حساب شده باشی.');
 const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','apikey':anon,'Authorization':'Bearer '+session.access_token},body:JSON.stringify(body)});
 let data;try{data=await r.json()}catch{throw Error('پاسخ Sync نامعتبر بود.')}
 if(!r.ok)throw Error(data.error||('Sync HTTP '+r.status));return data;
}
function device(id){if(typeof id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))throw Error('شناسه دستگاه معتبر نیست.');return id}
async function push(session,deviceId,changes,batchId=uuid()){
 device(deviceId);if(!Array.isArray(changes)||changes.length<1||changes.length>100)throw Error('Batch باید بین ۱ تا ۱۰۰ mutation داشته باشد.');
 return request(session,{action:'push',deviceId,batchId,protocolVersion,changes});
}
async function pull(session,deviceId,cursor='0',upperBound=null,limit=200){
 device(deviceId);if(!/^(0|[1-9][0-9]{0,18})$/.test(String(cursor)))throw Error('Cursor نامعتبر است.');
 if(upperBound!==null&&!/^(0|[1-9][0-9]{0,18})$/.test(String(upperBound)))throw Error('Upper bound نامعتبر است.');
 if(!Number.isInteger(limit)||limit<1||limit>200)throw Error('Limit باید بین ۱ تا ۲۰۰ باشد.');
 return request(session,{action:'pull',deviceId,cursor:String(cursor),upperBound:upperBound===null?null:String(upperBound),limit});
}
async function ack(session,deviceId,cursor){device(deviceId);if(!/^(0|[1-9][0-9]{0,18})$/.test(String(cursor)))throw Error('Cursor نامعتبر است.');return request(session,{action:'ack',deviceId,cursor:String(cursor)})}
async function conflicts(session,deviceId,limit=50,afterCreatedAt=null,afterId=null){device(deviceId);if(!Number.isInteger(limit)||limit<1||limit>100)throw Error('Limit نامعتبر است.');return request(session,{action:'conflicts_list',deviceId,limit,afterCreatedAt,afterId})}
window.RavandSync={protocolVersion,push,pull,ack,conflicts};
})();