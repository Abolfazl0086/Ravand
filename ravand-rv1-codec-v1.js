/* Canonical allowlisted rv1 -> E2EE domain records. Extraction only; no storage/network/UI effects. */
(function(root){
 'use strict';
 const assert=(v,c)=>{if(!v)throw Error(c);};
 const text=(v,max=4000)=>typeof v==='string'?v.slice(0,max):'';
 const id=(v)=>((typeof v==='string'&&v.length>0&&v.length<=256)||(typeof v==='number'&&Number.isSafeInteger(v)));
 const date=(v)=>{if(typeof v!=='string'||!v)return null;const d=new Date(v);return Number.isNaN(d.getTime())?null:d.toISOString().slice(0,10);};
 const day=(ordinal)=>{if(!Number.isSafeInteger(ordinal))return null;const d=new Date(ordinal*86400000);return Number.isNaN(d.getTime())?null:d.toISOString().slice(0,10);};
 const catLocal=(projectId,categoryId)=>String(projectId)+'::'+String(categoryId);
 const milestoneLocal=(projectId,milestoneId)=>String(projectId)+'::'+String(milestoneId);
 async function extract(snapshot,accountId,identityMap){
  assert(snapshot&&typeof snapshot==='object'&&!Array.isArray(snapshot),'invalid_rv1_snapshot');
  assert(identityMap&&typeof identityMap.resolve==='function','cloud_identity_map_unavailable');
  assert(Array.isArray(snapshot.projects)&&Array.isArray(snapshot.tasks),'rv1_core_arrays_missing');
  const projects=snapshot.projects.filter(p=>p&&typeof p==='object'&&id(p.id));
  const tasks=snapshot.tasks.filter(t=>t&&typeof t==='object'&&id(t.id));
  const projectCloud=new Map(),categoryCloud=new Map(),records=[];
  for(const p of projects){const key=String(p.id);projectCloud.set(key,await identityMap.resolve(accountId,'project',key));}
  for(const p of projects){
   const pid=String(p.id),pc=projectCloud.get(pid);
   records.push({entityType:'project',entityId:pc,operation:'upsert',payload:{schemaVersion:1,kind:'project',name:text(p.n||p.name,300),description:text(p.d||p.description,4000),color:text(p.c||p.color,32),icon:text(p.ic,64),startDate:date(p.startISO),dueDate:date(p.dueISO),status:text(p.st,40),archived:!!p.archived,star:!!p.star,parentCloudId:p.par&&projectCloud.has(String(p.par))?projectCloud.get(String(p.par)):null,createdAt:Number.isFinite(p.createdAt)?p.createdAt:null}});
   for(const cat of Array.isArray(p.categories)?p.categories:[]){
    if(!cat||!id(cat.id))continue;const local=catLocal(pid,cat.id),cloud=await identityMap.resolve(accountId,'category',local);categoryCloud.set(pid+'::'+String(cat.id),cloud);
    records.push({entityType:'category',entityId:cloud,operation:'upsert',payload:{schemaVersion:1,kind:'category',projectCloudId:pc,name:text(cat.n||cat.name,300),description:text(cat.d,2000),color:text(cat.c,32)}});
   }
   for(const m of Array.isArray(p.milestones)?p.milestones:[]){
    if(!m||!id(m.id))continue;const cloud=await identityMap.resolve(accountId,'milestone',milestoneLocal(pid,m.id));
    records.push({entityType:'milestone',entityId:cloud,operation:'upsert',payload:{schemaVersion:1,kind:'milestone',projectCloudId:pc,title:text(m.title||m.n,500),date:date(m.date),done:!!m.done}});
   }
  }
  for(const t of tasks){
   const projectId=t.p==null||t.p===''?null:String(t.p),projectIdCloud=projectId?projectCloud.get(projectId)||null:null;
   const catCloudId=projectId&&t.cat?categoryCloud.get(projectId+'::'+String(t.cat))||null:null;
   const cloud=await identityMap.resolve(accountId,'task',t.id);
   let scheduledDate=null;if(t.day!==null&&t.day!==undefined){assert(Number.isSafeInteger(Number(snapshot.d0)),'rv1_day_anchor_missing');scheduledDate=day(Number(snapshot.d0)+Number(t.day));}
   const overrides=[];if(t.dm&&typeof t.dm==='object'&&!Array.isArray(t.dm)){for(const [k,v] of Object.entries(t.dm)){const ordinal=Number(k);if(Number.isSafeInteger(ordinal))overrides.push({date:day(ordinal),done:!!v});}}
   records.push({entityType:'task',entityId:cloud,operation:'upsert',payload:{schemaVersion:1,kind:'task',title:text(t.t,1000),projectCloudId:projectIdCloud,categoryCloudId:catCloudId,priority:text(t.pr,24),scheduledDate,time:text(t.tm,100),startTime:text(t.st,40),endTime:text(t.en,40),completed:!!t.done,repeat:text(t.rep,100),notes:text(t.n,4000),recurrenceOverrides:overrides}});
  }
  for(const n of Array.isArray(snapshot.nts)?snapshot.nts:[]){
   if(!n||!id(n.id))continue;const cloud=await identityMap.resolve(accountId,'note',n.id);
   records.push({entityType:'note',entityId:cloud,operation:'upsert',payload:{schemaVersion:1,kind:'note',title:text(n.t,1000),body:text(n.b,10000),color:text(n.c,32)}});
  }
  return records;
 }
 root.RavandRv1Codec=Object.freeze({version:1,extract});
})(window);
