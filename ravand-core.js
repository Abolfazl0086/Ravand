/* Ravand integration layer: preserves the supplied visual system while restoring legacy workflows. */
(function () {
  'use strict';
  const q = s => document.querySelector(s);
  const qa = s => Array.from(document.querySelectorAll(s));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const idEq = (a,b) => String(a) === String(b);
  const dayISO = n => { const d = dateOf(n); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); };
  const offsetFromISO = s => { if(!s)return null; const p=String(s).slice(0,10).split('-').map(Number); if(p.length!==3||!p[0])return null; const d=new Date(p[0],p[1]-1,p[2]); const t=new Date();t.setHours(0,0,0,0);return Math.round((d-t)/86400000); };
  const dateLabelFormatter=new Intl.DateTimeFormat('fa-IR-u-ca-persian',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
  const dateLabel = n => n == null ? 'بدون تاریخ' : dateLabelFormatter.format(dateOf(n));
  const project = id => S.projects.find(p=>idEq(p.id,id)) || {id:'',n:'بدون پروژه',d:'',c:'#899692',ic:'folder',st:'act',par:''};
  const projectIds = id => new Set([String(id)]);
  const projectTasks = id => S.tasks.filter(t=>String(t.p||'')===String(id));
  const projectDone = id => {const p=project(id),list=projectTasks(id);return p.st==='done'||(list.length>0&&list.every(t=>t.done))};
  const projectStatus = p => p.archived?'بایگانی':projectDone(p.id)?'تکمیل‌شده':p.st==='pause'?'متوقف':'فعال';
  const projectDepth = () => 0;
  const priorityText = p => ({high:'بالا',mid:'متوسط',low:'پایین',none:'عادی'}[p]||'عادی');
  const priorityColor = p => ({high:'#ff4d5e',mid:'#f5b23c',low:'#35d46b',none:'#899692'}[p]||'#899692');
  const oldPriority = p => p==='high'?1:p==='mid'?2:p==='low'?3:4;
  const repOld = {day:'daily',week:'weekly',month:'monthly',year:'yearly',none:''};
  const repNew = {daily:'day',weekly:'week',monthly:'month',yearly:'year'};
  const oldView = v => v==='proj'?(S.pid||'projects'):({home:'inbox',all:'inbox',today:'today',upcoming:'upcoming',projects:'projects',calendar:'calendar',settings:'settings',plan:'today',imp:'inbox',late:'today',done:'inbox',notes:'inbox',tags:'inbox'}[v]||'inbox');

  /* Keep the previous storage contract readable by already-installed versions. */
  function persistLegacy(){
    try {
      const oldTasks = S.tasks.map(t => ({
        id:t.id,t:t.t,p:oldPriority(t.pr),proj:t.p||'inbox',
        date:t.day==null?'':dayISO(t.day),rep:repOld[t.rep||'none']||'',
        done:!!t.done,n:t.n||'',files:Array.isArray(t.files)?t.files:[],
        st:t.st||'',en:t.en||'',tm:t.tm||'',dm:t.dm||{}
      }));
      const oldProjects = S.projects.map(p => ({
        id:String(p.id),name:p.n||p.name||'پروژه',description:p.d||p.description||'',
        color:p.c||p.color||'#4386c6',startDate:p.startISO||'',dueDate:p.dueISO||'',par:'',categories:Array.isArray(p.categories)?p.categories:[],
        createdAt:p.createdAt||Date.now(),archived:!!p.archived,ravandStatus:p.st||'act',star:!!p.star,
        milestones:Array.isArray(p.milestones)?p.milestones:[]
      }));
      localStorage.setItem('karha-v1',JSON.stringify({tasks:oldTasks,projects:oldProjects,view:oldView(S.view)}));
      if(S.theme==='light'||S.theme==='dark')localStorage.setItem('karha-theme',S.theme);
    } catch(e) { console.warn('Ravand compatibility save failed',e); }
  }

  /* Remove demo records from the visual prototype; preserve real user data through migration. */
  if(!localStorage.getItem('ravand-design-migrated')){
    try{
      const old=JSON.parse(localStorage.getItem('karha-v1')||'null');
      if(old && (Array.isArray(old.tasks)||Array.isArray(old.projects))){
        S.tasks=(old.tasks||[]).filter(t=>t&&typeof t.t==='string').map(t=>({
          id:t.id||Date.now()+Math.random(),t:t.t,p:t.proj&&t.proj!=='inbox'?t.proj:'',
          pr:({1:'high',2:'mid',3:'low',4:'none'})[+t.p]||'none',
          day:offsetFromISO(t.date),st:t.st||'',en:t.en||'',tm:t.tm||'',
          rep:repNew[t.rep]||'none',done:!!t.done,n:t.n||'',
          files:Array.isArray(t.files)?t.files:[],dm:t.dm||{}
        }));
        S.projects=(old.projects||[]).filter(p=>p&&p.id).map(p=>{
          let due='',start='';try{if(p.dueDate)due=new Intl.DateTimeFormat('fa-IR-u-ca-persian',{day:'numeric',month:'long',year:'numeric'}).format(new Date(p.dueDate+'T12:00:00'));if(p.startDate)start=new Intl.DateTimeFormat('fa-IR-u-ca-persian',{day:'numeric',month:'long',year:'numeric'}).format(new Date(p.startDate+'T12:00:00'))}catch(e){}
          return {id:String(p.id),n:p.name||'پروژه',d:p.description||'',c:p.color||'#4386c6',ic:'folder',tot:0,dn:0,start:start,startISO:p.startDate||'',due:due,dueISO:p.dueDate||'',st:p.ravandStatus||'act',par:p.par||'',archived:!!p.archived,createdAt:p.createdAt||Date.now(),milestones:Array.isArray(p.milestones)?p.milestones:[],star:!!p.star};
        });
        S.nts=[];S.kb={};S.ex=[];S.fm={};
        if(S.projects.some(p=>p.id===String(old.view))){S.pid=String(old.view);S.view='proj'}else S.view=({inbox:'all'}[old.view]||(['today','upcoming','calendar','projects','settings'].includes(old.view)?old.view:'home'));
      } else {
        S.tasks=[];S.projects=[];S.nts=[];S.kb={};
      }
      S.nts=Array.isArray(S.nts)?S.nts:[];
      S.kb=S.kb&&typeof S.kb==='object'?S.kb:{};
      S.pr=S.pr||{n:'',a:0};
      S.theme=localStorage.getItem('karha-theme')||S.theme||'dark';
      save();
    }catch(e){
      /* Never expose prototype demo data if a legacy migration cannot be read. */
      S.tasks=[];S.projects=[];S.nts=[];S.kb={};S.ex=[];S.fm={};
      console.warn('Ravand migration skipped; initialized a clean state',e);
    }
    try{localStorage.setItem('ravand-design-migrated','1')}catch(e){}
  }
  S.tasks=(S.tasks||[]).filter(t=>t&&typeof t.t==='string').map(t=>({...t,p:typeof t.p==='string'?t.p:'',pr:t.pr||'low',rep:t.rep||'none',files:Array.isArray(t.files)?t.files:[],done:!!t.done}));
  S.projects=(S.projects||[]).filter(p=>p&&p.id).map(p=>({...p,n:p.n||p.name||'پروژه',d:p.d||p.description||'',c:p.c||p.color||'#4386c6',par:p.par||'',categories:Array.isArray(p.categories)?p.categories:[],milestones:Array.isArray(p.milestones)?p.milestones:[]}));
  function normalizeProjectModel(){
    const byId=new Map(S.projects.map(p=>[String(p.id),p])),rootOf=new Map(),rootsMap=new Map();
    const findRoot=p=>{
      let cur=p,path=[],seen=new Map();
      while(cur.par&&byId.has(String(cur.par))){
        const key=String(cur.id);
        if(seen.has(key)){const cycle=path.slice(seen.get(key)).sort();return byId.get(cycle[0])||p}
        seen.set(key,path.length);path.push(key);cur=byId.get(String(cur.par));
      }
      return cur;
    };
    S.projects.forEach(p=>{const root=findRoot(p);rootOf.set(String(p.id),root);rootsMap.set(String(root.id),root)});
    const categoryFor=new Map();
    S.projects.forEach(p=>{
      const root=rootOf.get(String(p.id));
      if(root&&String(root.id)!==String(p.id)){
        root.categories=root.categories||[];
        let base=root.categories.find(c=>String(c.legacyProjectId||'')===String(p.id));
        if(!base){base={id:'cat-'+String(p.id),n:p.n||'دسته‌بندی',d:p.d||'',c:p.c||'#3b9bff',legacyProjectId:String(p.id)};root.categories.push(base)}
        categoryFor.set(String(p.id),base.id);
        (p.categories||[]).forEach(c=>{
          const migratedId='cat-'+String(p.id)+'-'+String(c.id);
          if(!root.categories.some(x=>String(x.id)===migratedId))root.categories.push({...c,id:migratedId,n:(p.n||'پروژه فرعی')+' / '+(c.n||c.name||'دسته‌بندی'),legacyProjectId:String(p.id)+'::'+String(c.id)});
          categoryFor.set(String(p.id)+'::'+String(c.id),migratedId);
        });
        if(Array.isArray(p.milestones)&&p.milestones.length){root.milestones=root.milestones||[];p.milestones.forEach(m=>root.milestones.push({...m,id:'m-'+String(p.id)+'-'+String(m.id||Date.now()),title:(p.n||'پروژه فرعی')+' — '+(m.title||'مرحله')}))}
      }
    });
    S.tasks=(S.tasks||[]).map(t=>{
      const key=String(t.p||''),root=rootOf.get(key);
      if(root&&String(root.id)!==key)return {...t,p:String(root.id),cat:categoryFor.get(key+'::'+String(t.cat||''))||categoryFor.get(key)||''};
      return {...t,p:t.p&&byId.has(String(t.p))?String(t.p):'',cat:t.cat||''};
    });
    S.projects=Array.from(rootsMap.values()).map(p=>({...p,par:'',categories:(p.categories||[]).map(c=>({...c,id:String(c.id||('cat-'+Date.now())),n:c.n||c.name||'دسته‌بندی',c:c.c||'#3b9bff'}))}));
    S.projects.forEach(p=>{
      if(!p.categories.length)p.categories=[{id:'cat-design',n:'طراحی رابط',c:'#f5b23c'},{id:'cat-dev',n:'توسعه',c:'#3b9bff'},{id:'cat-test',n:'آزمایش',c:'#35d46b'},{id:'cat-release',n:'انتشار',c:'#9b7bff'}];
      const valid=new Set(p.categories.map(c=>String(c.id)));
      S.tasks.forEach(t=>{if(String(t.p)===String(p.id)&&t.cat&&!valid.has(String(t.cat)))t.cat=''});
    });
  }
  normalizeProjectModel();
  if(!Array.isArray(S.nts))S.nts=[];
  if(!S.kb||typeof S.kb!=='object')S.kb={};

  /* Reuse the existing attachment database so older files remain available. */
  let fileDB=null;const fileMem=new Map();
  const dbReady=new Promise(resolve=>{
    try{
      const req=indexedDB.open('karha-files',1);
      req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('f'))req.result.createObjectStore('f',{keyPath:'id'})};
      req.onsuccess=()=>{fileDB=req.result;resolve()};
      req.onerror=()=>resolve();
    }catch(e){resolve()}
  });
  const dbAction=(mode,fn)=>new Promise((resolve,reject)=>{
    if(!fileDB)return resolve(null);
    const tx=fileDB.transaction('f',mode),req=fn(tx.objectStore('f'));
    tx.oncomplete=()=>resolve(req&&req.result);
    tx.onerror=()=>reject(tx.error);
    tx.onabort=()=>reject(tx.error);
  });
  const putFile=async(id,blob)=>{await dbReady;if(fileDB)await dbAction('readwrite',s=>s.put({id,blob}));else fileMem.set(id,blob)};
  const getFile=async id=>{await dbReady;return fileDB?dbAction('readonly',s=>s.get(id)).then(x=>x&&x.blob):fileMem.get(id)};
  const delFile=async id=>{await dbReady;fileMem.delete(id);if(fileDB)try{await dbAction('readwrite',s=>s.delete(id))}catch(e){}};
  const pendingUploads=[];
  const expandedNotes=new Set(),expandedFiles=new Set();

  const fileSizeLabel=n=>!n?'پیوست':n<1024?fa(n)+' بایت':n<1048576?(n/1024).toFixed(1)+' کیلوبایت':(n/1048576).toFixed(1)+' مگابایت';
  function taskFilesHtml(t){
    if(!expandedFiles.has(String(t.id)))return '';
    return '<div class="att" data-drop="'+esc(t.id)+'">'+(t.files||[]).map(f=>'<div class="fh fr"><span class="fn">'+esc(f.name)+'</span><span class="fs">'+esc(f.sizeLabel||fileSizeLabel(f.size))+'</span><span class="fa"><button class="ib2" data-file-open="'+esc(f.id)+'">بازکردن</button><button class="ib2" data-file-remove="'+esc(t.id)+'|'+esc(f.id)+'">حذف</button></span></div>').join('')+'<label class="ib2">افزودن فایل<input type="file" multiple data-file-add="'+esc(t.id)+'" hidden></label></div>';
  }
  function taskCard(t){
    const p=project(t.p),isDone=!!t.done;
    const fileCount=(t.files||[]).length;
    return '<div class="row '+(isDone?'done':'')+'" style="--c:'+p.c+'"><button class="cb" data-task-toggle="'+esc(t.id)+'" data-day="'+(t.occDay!=null?t.occDay:(t.day==null?'':t.day))+'">'+I('check')+'</button><span class="tt">'+esc(t.t)+'</span><div class="task-details"><span class="tag" style="--c:'+p.c+'">'+esc(p.n)+'</span><span class="tag" style="--c:'+priorityColor(t.pr)+'">'+priorityText(t.pr)+'</span><span class="meta">'+(t.day==null?'':dateLabel(t.day))+(t.tm?' • '+esc(t.tm):'')+(t.rep&&t.rep!=='none'?' • تکرار':'')+'</span></div><span class="ra"><button data-te="'+esc(t.id)+'" title="ویرایش">'+I('edit')+'</button><button data-note="'+esc(t.id)+'" title="جزئیات">'+I('doc')+'</button><button data-att="'+esc(t.id)+'" title="پیوست‌ها">'+I('clip')+(fileCount?' '+fa(fileCount):'')+'</button><button data-task-delete="'+esc(t.id)+'" title="حذف">'+I('x')+'</button></span>'+(expandedNotes.has(String(t.id))?'<div class="pn"><textarea class="note" data-task-note="'+esc(t.id)+'" rows="3" placeholder="جزئیات کار...">'+esc(t.n||'')+'</textarea></div>':'')+taskFilesHtml(t)+'</div>';
  }
  const tasksForDay = day => S.tasks.flatMap(t=>{
    if(!t.rep||t.rep==='none')return t.day===day?[t]:[];
    if(t.day==null||day<t.day)return [];
    const a=jp(t.day),b=jp(day);
    const match=t.rep==='day'||(t.rep==='week'&&(day-t.day)%7===0)||(t.rep==='month'&&a.day===b.day)||(t.rep==='year'&&a.day===b.day&&a.month===b.month);
    if(!match)return [];
    const key=S.d0+day;
    return [{...t,occDay:day,done:!!(t.dm||{})[key]}];
  });
  function listTasks(list){
    return list.map(taskCard).join('')||'<div class="empty">موردی برای نمایش وجود ندارد.</div>';
  }
  function taskCounts(){
    const today=tasksForDay(0),open=S.tasks.filter(t=>!t.done);
    return {today:today.length,open:open.length,done:S.tasks.filter(t=>t.done).length,important:S.tasks.filter(t=>t.pr==='high'&&!t.done).length,late:S.tasks.filter(t=>!t.done&&(!t.rep||t.rep==='none')&&t.day!=null&&t.day<0).length};
  }
  function pageHead(icon,title,sub){
    return '<div class="ban"><div class="bt"><span class="bico">'+I(icon)+'</span><div><h1>'+title+'</h1><p>'+sub+'</p></div></div></div>';
  }
  function homePage(){
    const c=taskCounts(),today=tasksForDay(0),undated=S.tasks.filter(t=>t.day==null&&!t.done);
    return '<div class="top"><label class="search">'+I('search')+'<input id="gs" placeholder="جستجو در کارها، پروژه‌ها و یادداشت‌ها..."></label><span class="sp"></span><button class="bell" data-notify>'+I('bell')+(c.late?'<i></i>':'')+'</button><button class="av" data-go="profile">'+AV(S.pr.a||0,42)+'</button></div>'+
      '<div class="ban"><div><h1>سلام '+esc(S.pr.n||'')+'!</h1><p>امروز فرصت تازه‌ای برای پیشرفت است.</p></div></div>'+
      '<div class="stats">'+stat('#2de2b4','list',c.open,'کارهای باز')+stat('#3b9bff','cal',c.today,'کارهای امروز')+stat('#f5b23c','star',c.important,'کارهای مهم')+stat('#35d46b','ok',c.done,'تکمیل‌شده')+'</div>'+
      '<div class="sec"><div class="sh"><h2>'+I('cal')+'کارهای امروز</h2><span class="sp"></span><button class="link" data-go="today">مشاهده همه</button><button class="link" data-go="upcoming">کارهای آینده</button></div>'+listTasks(today.slice(0,5))+'</div>'+(undated.length?'<div class="sec"><div class="sh"><h2>'+I('inbox')+'کارهای بدون تاریخ</h2><span class="sp"></span><button class="link" data-go="upcoming">مشاهده آینده</button></div>'+listTasks(undated.slice(0,5))+'</div>':'')+
      '<div class="two"><div class="sec"><div class="sh"><h2>'+I('folder')+'پروژه‌ها</h2><span class="sp"></span><button class="link" data-go="projects">مشاهده همه</button></div><div class="chips">'+S.projects.filter(p=>!p.archived).slice(0,5).map(p=>'<button class="chip" data-op="'+esc(p.id)+'" style="--c:'+p.c+'"><i></i>'+esc(p.n)+'</button>').join('')+'</div></div><div class="sec"><div class="sh"><h2>'+I('doc')+'یادداشت‌ها</h2><span class="sp"></span><button class="link" data-go="notes">مشاهده همه</button></div>'+S.nts.slice(0,3).map(n=>'<div class="note" data-nv="'+esc(n.id)+'">'+esc(n.t)+'</div>').join('')+'</div></div>';
  }
  function todayPage(){
    const d=Number(S.day||0),A=tasksForDay(d),overdue=S.tasks.filter(t=>!t.done&&(!t.rep||t.rep==='none')&&t.day!=null&&t.day<d).sort((a,b)=>(a.day??0)-(b.day??0)),done=A.filter(t=>t.done).length,pc=A.length?Math.round(done/A.length*100):0;
    return '<div class="top"><label class="search">'+I('search')+'<input id="gs" placeholder="جستجوی سریع..."></label><span class="sp"></span><button class="bell" data-notify>'+I('bell')+'</button></div>'+
      pageHead('cal',d===0?'امروز':dateLabel(d),'برنامه و کارهای این روز')+
      '<div class="toolbar"><div class="dn"><button data-d="-1">'+I('chR')+'</button><div>'+dateLabel(d)+'</div><button data-d="1">'+I('chL')+'</button></div><button class="sel" data-go="upcoming">کارهای آینده</button><button class="btn" data-new>'+I('plus')+'کار جدید</button></div>'+
      '<div class="stats">'+stat('#2de2b4','ok',done,'تکمیل‌شده')+stat('#3b9bff','list',A.length+overdue.length,'کل کارها')+stat('#f5b23c','chart',pc+'٪','پیشرفت')+stat('#35d46b','clock',A.filter(t=>t.st).length,'زمان‌بندی‌شده')+'</div>'+
      '<div class="cols">'+(overdue.length?'<div class="sec"><div class="sh"><h2>'+I('flag')+'عقب‌افتاده</h2><span class="sp"></span><button class="link" data-go="late">مشاهده همه</button></div>'+listTasks(overdue)+'</div>':'')+'<div class="sec"><div class="sh"><h2>'+I('ok')+'کارهای روز</h2><span class="sp"></span><button class="btn" data-new>'+I('plus')+'کار جدید</button></div>'+listTasks(A)+'</div><div class="sec"><div class="sh"><h2>'+I('clock')+'برنامه روز</h2></div>'+(A.filter(t=>t.st).sort((a,b)=>(a.st||'').localeCompare(b.st||'')).map(t=>'<div class="tli"><small>'+esc(t.tm||t.st)+'</small>'+esc(t.t)+'</div>').join('')||'<p class="empty">برای این روز ساعتی ثبت نشده است.</p>')+'</div></div>';
  }
  function allTasksPage(){
    const filter=S.allFilter||'all',open=S.tasks.filter(t=>!t.done),done=S.tasks.filter(t=>t.done);
    const sortTasks=a=>a.sort((x,y)=>({high:0,mid:1,low:2,none:3}[x.pr]??3)-({high:0,mid:1,low:2,none:3}[y.pr]??3)||(x.day??99999)-(y.day??99999));
    const groups=[{id:'',n:'بدون پروژه',c:'#899692'},...S.projects.map(p=>({id:p.id,n:p.n,c:p.c}))];
    const groupHtml=filter==='done'?'':groups.map(g=>{const list=sortTasks(open.filter(t=>String(t.p||'')===String(g.id)));return list.length?'<div class="sec"><div class="sh"><h2><i class="dot" style="background:'+g.c+'"></i>'+esc(g.n)+'</h2><span class="sp"></span><span class="meta">'+fa(list.length)+' کار باز</span></div>'+listTasks(list)+'</div>':''}).join('');
    const doneHtml=filter==='open'?'':(done.length?'<div class="sec"><div class="sh"><h2>'+I('ok')+'انجام‌شده</h2><span class="sp"></span><span class="meta">'+fa(done.length)+' کار</span></div>'+listTasks(sortTasks(done.slice()))+'</div>':'');
    return '<div class="top"><label class="search">'+I('search')+'<input id="gs" placeholder="جستجو در همه کارها..."></label><span class="sp"></span><button class="bell" data-notify>'+I('bell')+'</button></div>'+pageHead('list','فهرست همه کارها','همهٔ کارهای باز و تکمیل‌شده، دسته‌بندی‌شده بر اساس پروژه')+'<div class="toolbar"><div class="seg"><button data-allfilter="all" class="'+(filter==='all'?'on':'')+'">همه</button><button data-allfilter="open" class="'+(filter==='open'?'on':'')+'">باز</button><button data-allfilter="done" class="'+(filter==='done'?'on':'')+'">تکمیل‌شده</button></div><span class="sp"></span><button class="btn" data-new>'+I('plus')+'کار جدید</button></div>'+(open.length||done.length?groupHtml+doneHtml:'<div class="empty">هنوز کاری ثبت نشده است.</div>');
  }
  function upcomingPage(){
    const future=S.tasks.filter(t=>(!t.rep||t.rep==='none')&&t.day!=null&&t.day>0&&!t.done).map(t=>({...t,occDay:t.day}));
    for(let d=1;d<=90;d++)future.push(...tasksForDay(d).filter(t=>t.rep&&t.rep!=='none'&&!t.done).map(t=>({...t,occDay:d})));
    const unique=new Map();future.forEach(t=>unique.set(String(t.id)+'|'+String(t.occDay),t));
    const items=[...unique.values()].sort((a,b)=>(a.occDay??a.day)-(b.occDay??b.day)||(a.st||'99:99').localeCompare(b.st||'99:99'));
    const groups=new Map();items.forEach(t=>{const d=t.occDay??t.day;if(!groups.has(d))groups.set(d,[]);groups.get(d).push(t)});
    return '<div class="top"><label class="search">'+I('search')+'<input id="gs" placeholder="جستجو در کارهای آینده..."></label><span class="sp"></span><button class="bell" data-notify>'+I('bell')+'</button></div>'+pageHead('cal','کارهای آینده','کارهای برنامه‌ریزی‌شده در روزهای پیش رو')+'<div class="toolbar"><button class="sel" data-go="today">بازگشت به امروز</button><span class="sp"></span><button class="btn" data-new>'+I('plus')+'کار جدید</button></div>'+(items.length?[...groups.entries()].map(([d,list])=>'<div class="sec"><div class="sh"><h2>'+esc(dateLabel(d))+'</h2><span class="sp"></span><span class="meta">'+fa(list.length)+' کار</span></div>'+listTasks(list)+'</div>').join(''):'<div class="empty">کار آینده‌ای ثبت نشده است.</div>');
  }
  function sideBar(){
    return '<div style="height:58px;flex:none"></div>'+NAV.map((n,i)=>n?'<button class="nav '+(S.view===n[0]||(n[0]==="projects"&&S.view==="proj")||(n[0]==="notes"&&S.view==="note")?"on":"")+'" data-go="'+n[0]+'">'+I(n[2])+n[1]+'</button>'+(i===0?'<button class="nav '+(S.view==="all"?"on":"")+'" data-go="all">'+I('list')+'فهرست کارها</button>':'')+(i===1?'<button class="nav '+(S.view==="upcoming"?"on":"")+'" data-go="upcoming">'+I('cal')+'کارهای آینده</button>':''):'<hr>').join('')+'<div class="tip">'+I('leaf')+'با برنامه‌ریزی بهتر،<br>به اهدافت نزدیکتر شو...</div><div class="rnd"><button id="th" title="تغییر تم">'+I('moon')+'</button><button data-go="plan" title="آمار">'+I('chart')+'</button></div>';
  }
  function projectsPage(){
    const qv=(S.pq||'').trim().toLowerCase(),filter=S.pst||'all',sort=S.projectSort||'newest';
    const all=S.projects.filter(p=>(!qv||(p.n+' '+p.d).toLowerCase().includes(qv))&&(filter==='all'||(filter==='active'&&!p.archived&&p.st!=='pause'&&!projectDone(p.id))||(filter==='completed'&&!p.archived&&projectDone(p.id))||(filter==='paused'&&!p.archived&&p.st==='pause'&&!projectDone(p.id))||(filter==='archived'&&p.archived))).sort((a,b)=>Number(!!b.star)-Number(!!a.star)||(sort==='oldest'?(a.createdAt||0)-(b.createdAt||0):sort==='progress'?((projectTasks(b.id).filter(t=>t.done).length/Math.max(1,projectTasks(b.id).length))-(projectTasks(a.id).filter(t=>t.done).length/Math.max(1,projectTasks(a.id).length))):sort==='deadline'?(a.dueISO||'9999').localeCompare(b.dueISO||'9999'):(b.createdAt||0)-(a.createdAt||0)));
    const counts={all:S.projects.length,active:S.projects.filter(p=>!p.archived&&p.st!=='pause'&&!projectDone(p.id)).length,completed:S.projects.filter(p=>!p.archived&&projectDone(p.id)).length,paused:S.projects.filter(p=>!p.archived&&p.st==='pause'&&!projectDone(p.id)).length,archived:S.projects.filter(p=>p.archived).length};
    const taskTotal=S.tasks.length,taskDone=S.tasks.filter(t=>t.done).length;
    return '<div class="top"><label class="search">'+I('search')+'<input id="gs" placeholder="جستجو در پروژه‌ها..."></label><span class="sp"></span><button class="bell" data-notify>'+I('bell')+'</button></div>'+
      pageHead('folder','پروژه‌ها','مدیریت پروژه‌ها، مراحل و کارهای مرتبط')+
      '<div class="stats">'+stat('#2de2b4','folder',counts.all,'کل پروژه‌ها')+stat('#35d46b','play',counts.active,'فعال')+stat('#3b9bff','ok',counts.completed,'تکمیل‌شده')+stat('#f5b23c','pause',counts.paused,'متوقف')+stat('#899692','list',taskTotal,'کل کارها')+'</div>'+
      '<div class="toolbar"><button class="btn" data-np>'+I('plus')+'پروژه جدید</button><input id="pq" value="'+esc(S.pq||'')+'" placeholder="جستجوی پروژه..."><select class="sel" id="ps">'+[['all','همه'],['active','فعال'],['completed','تکمیل‌شده'],['paused','متوقف'],['archived','بایگانی']].map(o=>'<option value="'+o[0]+'" '+(filter===o[0]?'selected':'')+'>'+o[1]+'</option>').join('')+'</select><select class="sel" id="projectSort">'+[['newest','جدیدترین'],['oldest','قدیمی‌ترین'],['progress','بیشترین پیشرفت'],['deadline','نزدیک‌ترین مهلت']].map(o=>'<option value="'+o[0]+'" '+(sort===o[0]?'selected':'')+'>'+o[1]+'</option>').join('')+'</select></div>'+
      '<div class="grid">'+all.map(p=>{
        const tasks=projectTasks(p.id),done=tasks.filter(t=>t.done).length,progress=projectDone(p.id)?100:(tasks.length?Math.round(done/tasks.length*100):0);
        return '<article class="pc" style="--c:'+p.c+'"><div class="pch"><span class="ic">'+I(p.ic||'folder')+'</span><div><h3>'+esc(p.n)+'</h3><p>'+esc(p.d||'بدون توضیحات')+'</p></div><span class="ra"><button data-pstar="'+esc(p.id)+'" title="علاقه‌مندی">'+I('star','color:var(--or);fill:'+(p.star?'var(--or)':'none'))+'</button><button data-pedit="'+esc(p.id)+'">'+I('edit')+'</button><button data-parchive="'+esc(p.id)+'">'+I('archive')+'</button></span></div><div class="pm"><span>'+fa(done)+' از '+fa(tasks.length)+' کار</span><span>'+esc(p.due||'بدون مهلت')+'</span></div><div class="bar"><i style="width:'+progress+'%;--c:'+p.c+'"></i></div><div class="pa"><button data-op="'+esc(p.id)+'">مشاهده پروژه</button><button data-pdelete="'+esc(p.id)+'">حذف</button></div><small style="color:var(--mu)">'+fa((p.categories||[]).length)+' دسته‌بندی</small></article>';
      }).join('')||'<div class="empty">پروژه‌ای ثبت نشده است. از «پروژه جدید» شروع کن.</div>'+'</div>';
  }
  function projectDetailPage(){
    const p=project(S.pid);if(!p.id)return pageHead('folder','پروژه پیدا نشد','پروژه انتخاب‌شده در دسترس نیست');
    p.categories=Array.isArray(p.categories)?p.categories:[];
    const allProjectTasks=projectTasks(p.id),taskFilter=S.ptf||'all',tasks=allProjectTasks.filter(t=>taskFilter==='all'||(taskFilter==='open'&&!t.done)||(taskFilter==='done'&&t.done)).sort((a,b)=>Number(a.done)-Number(b.done)||(a.day??99999)-(b.day??99999)),done=allProjectTasks.filter(t=>t.done).length,progress=projectDone(p.id)?100:(allProjectTasks.length?Math.round(done/allProjectTasks.length*100):0),milestones=p.milestones||[];
    const categories=[{id:'',n:'بدون دسته‌بندی',c:'#899692'},...p.categories];
    const board=categories.map(cat=>{
      const items=tasks.filter(t=>String(t.cat||'')===String(cat.id));
      const count=items.length,finished=items.filter(t=>t.done).length;
      return '<section class="col" style="--c:'+esc(cat.c||'#899692')+'"><div class="sh"><h2>'+I('folder','color:'+esc(cat.c||'#899692'))+esc(cat.n)+'</h2><span class="meta">'+fa(count)+' کار</span><span class="sp"></span>'+(cat.id?'<button class="link" data-cat-edit="'+esc(cat.id)+'">ویرایش</button><button class="link" data-cat-delete="'+esc(cat.id)+'">حذف</button>':'')+'<button class="link" data-cat-new="'+esc(cat.id||'__none')+'">'+I('plus')+'کار جدید</button></div><div class="meta" style="margin-bottom:8px">'+fa(finished)+' از '+fa(count)+' انجام‌شده</div>'+listTasks(items)+'</section>';
    }).join('');
    return '<div class="top"><button class="link" data-go="projects">بازگشت به پروژه‌ها</button><span class="sp"></span><button class="bell" data-notify>'+I('bell')+'</button></div>'+
      '<div class="ban"><div class="bt"><span class="bico">'+I('folder')+'</span><div><h1>'+esc(p.n)+'</h1><p>'+esc(p.d||'')+'</p><span class="chip">'+esc(projectStatus(p))+'</span><p class="meta">'+(p.start?('شروع: '+esc(p.start)+' • '):'')+(p.due?('پایان: '+esc(p.due)):'')+'</p></div></div><div class="bt"><button class="btn" data-pedit="'+esc(p.id)+'">'+I('edit')+'ویرایش</button><button class="sel" data-star title="علاقه‌مندی">'+I('star','color:var(--or);fill:'+(p.star?'var(--or)':'none'))+'</button><button class="sel" data-parchive="'+esc(p.id)+'">'+(p.archived?'بازگردانی':'بایگانی')+'</button></div></div>'+
      '<div class="stats">'+stat('#2de2b4','list',allProjectTasks.length,'کل کارها')+stat('#35d46b','ok',done,'انجام‌شده')+stat('#3b9bff','chart',progress+'٪','پیشرفت')+stat('#f5b23c','folder',p.categories.length,'دسته‌بندی‌ها')+'</div>'+
      '<div class="toolbar"><h2>دسته‌بندی‌های پروژه</h2><span class="sp"></span><div class="seg"><button data-ptfilter="all" class="'+(taskFilter==='all'?'on':'')+'">همه</button><button data-ptfilter="open" class="'+(taskFilter==='open'?'on':'')+'">باز</button><button data-ptfilter="done" class="'+(taskFilter==='done'?'on':'')+'">انجام‌شده</button></div><button class="btn" data-cat-add>'+I('plus')+'دسته‌بندی جدید</button><button class="btn" data-new>'+I('plus')+'کار جدید</button></div>'+
      '<div class="kb">'+board+'</div>'+
      '<div class="sec"><div class="sh"><h2>'+I('flag')+'مراحل و نقاط عطف</h2><span class="sp"></span><button class="btn" data-mnew>'+I('plus')+'مرحله جدید</button></div>'+(milestones.map(m=>'<div class="row '+(m.done?'done':'')+'"><button class="cb" data-mdone="'+esc(m.id)+'">'+I('check')+'</button><span class="tt">'+esc(m.title)+'</span><span class="meta">'+esc(m.dateLabel||m.date||'بدون تاریخ')+'</span><button class="ib2" data-mdelete="'+esc(m.id)+'">حذف</button></div>').join('')||'<p class="empty">هنوز مرحله‌ای ثبت نشده است.</p>')+'</div>';
  }
  function taskListPage(kind){
    const c=taskCounts(),list=kind==='imp'?S.tasks.filter(t=>t.pr==='high'&&!t.done):kind==='done'?S.tasks.filter(t=>t.done):S.tasks.filter(t=>!t.done&&(!t.rep||t.rep==='none')&&t.day!=null&&t.day<0);
    const title=kind==='imp'?'کارهای مهم':kind==='done'?'تکمیل‌شده':'عقب‌افتاده';
    return '<div class="top"><label class="search">'+I('search')+'<input id="gs" placeholder="جستجو..."></label><span class="sp"></span><button class="bell" data-notify>'+I('bell')+'</button></div>'+pageHead(kind==='imp'?'star':kind==='done'?'ok':'flag',title,'کارهای مرتبط با وضعیت انتخاب‌شده')+'<div class="sec"><div class="sh"><h2>'+fa(list.length)+' کار</h2><span class="sp"></span>'+(kind==='imp'?'<button class="btn" data-new>'+I('plus')+'کار جدید</button>':'')+'</div>'+listTasks(list)+'</div>';
  }
  function calendarPage(){
    const anchor=Number(S.cd||0),mode=S.cm||'month',base=dateOf(anchor),j=jp(anchor),first=anchor-j.day+1;
    const monthDays=[];let d=first;while(jp(d).month===j.month&&monthDays.length<32){monthDays.push(d);d++}
    const start=(dateOf(first).getDay()+1)%7,weekStart=anchor-((dateOf(anchor).getDay()+1)%7);
    const days=mode==='week'?Array.from({length:7},(_,i)=>weekStart+i):mode==='day'?[anchor]:Array.from({length:Math.ceil((start+monthDays.length)/7)*7},(_,i)=>first-start+i);
    CM={f:first,len:monthDays.length};
    const cells=days.map(n=>{const a=tasksForDay(n);return '<button class="cc '+(n===0?'td ':'')+(n===anchor?'sl':'')+'" data-cs="'+n+'"><b>'+fa(jp(n).day)+'</b>'+a.slice(0,2).map(t=>'<span class="ct" style="--c:'+project(t.p).c+'">'+esc(t.t)+'</span>').join('')+(a.length>2?'<small>+'+fa(a.length-2)+'</small>':'')+'</button>'}).join('');
    return '<div class="top"><label class="search">'+I('search')+'<input id="gs" placeholder="جستجوی کارها..."></label><span class="sp"></span><button class="bell" data-notify>'+I('bell')+'</button></div>'+pageHead('cal','تقویم','نمای ماهانه، هفتگی و روزانه با تاریخ شمسی')+'<div class="toolbar"><div class="seg">'+[['month','ماه'],['week','هفته'],['day','روز']].map(o=>'<button data-cm="'+o[0]+'" class="'+(mode===o[0]?'on':'')+'">'+o[1]+'</button>').join('')+'</div><div class="dn"><button data-cn="-1">'+I('chR')+'</button><div>'+F(anchor,{month:'long',year:'numeric'})+'</div><button data-cn="1">'+I('chL')+'</button></div><button class="sel" data-ct>امروز</button><button class="btn" data-ca>'+I('plus')+'کار جدید</button></div><div class="sec"><div class="cg">'+['ش','ی','د','س','چ','پ','ج'].map(x=>'<div class="wd">'+x+'</div>').join('')+cells+'</div></div>'+(mode==='day'?'<div class="sec">'+listTasks(tasksForDay(anchor))+'</div>':'');
  }
  function planPage(){
    const weekStart=-((dateOf(0).getDay()+1)%7)+(Number(S.pw||0)*7),days=Array.from({length:7},(_,i)=>weekStart+i);
    return '<div class="top"><label class="search"><input id="gs" placeholder="جستجو..."></label><span class="sp"></span><button class="bell" data-notify>'+I('bell')+'</button></div>'+pageHead('clock','برنامه‌ریزی','برنامه هفتگی، تایمر تمرکز و شمارش معکوس امتحان‌ها')+
      '<div class="stats"><div class="st" style="--c:#31E6C0;display:block"><span>تایمر تمرکز</span><b id="tmv" style="font-size:38px;display:block;text-align:center">'+mm(TM.s)+'</b><div class="row"><button class="btn" id="tg">'+(TM.run?'توقف':'شروع')+'</button><button class="sel" id="tr">از نو</button></div><small>امروز: '+fa((S.fm||{})[S.d0]||0)+' دقیقه</small></div><div class="st" style="--c:#3b9bff;display:block"><span>ساعت‌های برنامه‌ریزی‌شده</span><b>'+fa(S.tasks.filter(t=>t.day===0&&t.st).length)+'</b><small>کار زمان‌بندی‌شده امروز</small></div><div class="st" style="--c:#f5b23c;display:block"><span>امتحان‌ها</span><button class="link" data-ex>افزودن امتحان</button>'+(S.ex||[]).map(e=>'<div class="row"><span class="tt">'+esc(e.n)+'</span><span class="tag">'+fa(e.o-S.d0)+' روز</span><button data-xd="'+esc(e.id)+'">حذف</button></div>').join('')+'</div></div>'+
      '<div class="sec"><div class="sh"><h2>جدول هفتگی</h2><span class="sp"></span><button data-pw="-1">هفته قبل</button><button data-pw="1">هفته بعد</button></div><div class="tw">'+days.map(n=>'<div><div class="dh '+(n===0?'td':'')+'">'+F(n,{weekday:'short',day:'numeric'})+'</div><div class="dg" data-dg="'+n+'" style="height:480px">'+tasksForDay(n).filter(t=>t.st).map(t=>'<button class="tb" data-te="'+esc(t.id)+'" style="top:'+((Number((t.st||'07:00').slice(0,2))-7)*28)+'px;height:48px;--c:'+project(t.p).c+'"><b>'+esc(t.t)+'</b><small>'+esc(t.tm||t.st)+'</small></button>').join('')+'</div></div>').join('')+'</div></div>';
  }
  function settingsPage(){
    const android=document.body.dataset.appMode==='android';
    return '<div class="top"><span class="sp"></span><button class="bell" data-notify>'+I('bell')+'</button></div>'+pageHead('gear','تنظیمات','مدیریت ظاهر، داده‌ها و به‌روزرسانی Ravand')+
      '<div class="two"><section class="sec"><div class="sh"><h2>'+I('moon')+'حالت نمایش</h2></div><p>تم برنامه را بین روشن و تیره تغییر بده.</p><button class="btn" data-theme-toggle>تغییر به حالت '+(S.theme==='dark'?'روشن':'تیره')+'</button></section>'+
      '<section class="sec"><div class="sh"><h2>'+I('download')+'پشتیبان‌گیری</h2></div><p>از کارها، پروژه‌ها، یادداشت‌ها و پیوست‌ها نسخه پشتیبان بساز.</p><button class="btn" id="backup">دریافت نسخه پشتیبان</button></section>'+
      '<section class="sec"><div class="sh"><h2>'+I('upload')+'بازیابی اطلاعات</h2></div><p>اطلاعات را از فایل پشتیبان قبلی برگردان.</p><button class="btn" id="restoreBtn">انتخاب فایل پشتیبان</button><input id="restoreFile" type="file" accept="application/json,.json" hidden></section>'+
      '<section class="sec"><div class="sh"><h2>'+I('refresh')+'بازنشانی کامل</h2></div><p>تمام کارها، پروژه‌ها و تنظیمات شخصی پاک می‌شوند. این کار برگشت‌پذیر نیست.</p><button class="sel" id="resetApp">بازنشانی کامل برنامه</button></section>'+
      (android?'<section class="sec"><div class="sh"><h2>'+I('refresh')+'به‌روزرسانی اندروید</h2></div><p>نسخهٔ جدید را بررسی و در صورت وجود، بدون نصب APK اعمال کن.</p><button class="btn" id="manualUpdate">بررسی و بروزرسانی برنامه</button></section>':'<section class="sec"><div class="sh"><h2>'+I('monitor')+'نصب دسکتاپ</h2></div><p>Ravand را به‌صورت برنامهٔ وب روی دسکتاپ نصب کن.</p><button class="btn" id="pwaInstall">نصب Ravand روی دسکتاپ</button></section>')+
      '<section class="sec"><div class="sh"><h2>درباره Ravand</h2></div><p>نسخه '+esc(document.querySelector('meta[name="ravand-version"]')?.content||'15')+' • داده‌ها روی همین دستگاه ذخیره می‌شوند.</p></section></div>'+
      '<div class="ov" id="resetModal" hidden><div class="md"><h2>تأیید بازنشانی</h2><p>همهٔ داده‌های برنامه پاک خواهند شد. قبل از ادامه نسخهٔ پشتیبان بگیر.</p><div class="row"><button class="btn" id="resetConfirm">بله، بازنشانی کن</button><button class="sel" id="resetCancel">انصراف</button></div></div></div>';
  }
  function tagsPage(){return '<div class="top"><span class="sp"></span><button class="bell" data-notify>'+I('bell')+'</button></div>'+pageHead('tag','برچسب‌ها','این بخش برای مدیریت برچسب‌ها در نسخه‌های بعدی حفظ شده است.')+'<div class="sec empty">ساختار این بخش حفظ شده و در مرحلهٔ بعدی تکمیل می‌شود.</div>';}
  function notifications(){
    const overdue=S.tasks.filter(t=>!t.done&&(!t.rep||t.rep==='none')&&t.day!=null&&t.day<0),today=tasksForDay(0).filter(t=>!t.done);
    modal('<h2>اعلان‌ها<button id="x">'+I('x')+'</button></h2><h3>عقب‌افتاده</h3>'+listTasks(overdue)+'<h3>امروز</h3>'+listTasks(today));
  }

  window.home=homePage;
  window.allTasksPage=allTasksPage;
  window.today=todayPage;
  window.upcoming=upcomingPage;
  window.side=sideBar;
  window.projects=projectsPage;
  window.pdet=projectDetailPage;
  window.listPg=taskListPage;
  window.calPg=calendarPage;
  window.planPg=planPage;
  window.settingsPg=settingsPage;
  window.tagsPg=tagsPage;

  window.tform=function(id,def,pr,st,en){
    pendingUploads.length=0;
    const t=id?S.tasks.find(x=>idEq(x.id,id)):{id:null,t:'',p:S.view==='proj'&&S.pid?S.pid:(S.projects[0]?S.projects[0].id:''),cat:S.taskCat||'',pr:pr||'mid',day:def==null?0:def,st:st||'',en:en||'',rep:'none',done:false,n:'',files:[]};
    if(!t)return;
    const options=(start,end,current)=>(current!=null&&(current<start||current>end)?'<option value="'+current+'" selected>'+esc(dateLabel(current))+'</option>':'')+Array.from({length:end-start+1},(_,i)=>start+i).map(n=>'<option value="'+n+'" '+(current===n?'selected':'')+'>'+esc(dateLabel(n))+'</option>').join('');
    const projOptions='<option value="" '+(!t.p?'selected':'')+'>بدون پروژه</option>'+S.projects.map(p=>'<option value="'+esc(p.id)+'" '+(t.p===p.id?'selected':'')+'>'+esc(p.n)+'</option>').join('');
    const categoryOptions=(pid,current)=>{const p=S.projects.find(x=>String(x.id)===String(pid));return '<option value="">بدون دسته‌بندی</option>'+(p?(p.categories||[]).map(c=>'<option value="'+esc(c.id)+'" '+(String(current||'')===String(c.id)?'selected':'')+'>'+esc(c.n)+'</option>').join(''):'')};
    const form='<h2>'+(id?'ویرایش کار':'کار جدید')+'<button id="x">'+I('x')+'</button></h2>'+
      '<input id="mt" maxlength="200" value="'+esc(t.t)+'" placeholder="عنوان کار...">'+
      '<div class="f2"><label class="fl">'+I('cal')+'<select id="md_d">'+options(-30,335,t.day==null?null:t.day)+'<option value="" '+(t.day==null?'selected':'')+'>بدون تاریخ</option></select></label>'+
      '<label class="fl">'+I('flag')+'<select id="md_p">'+[['high','بالا'],['mid','متوسط'],['low','پایین'],['none','عادی']].map(o=>'<option value="'+o[0]+'" '+(t.pr===o[0]?'selected':'')+'>اولویت: '+o[1]+'</option>').join('')+'</select></label>'+
      '<label class="fl">'+I('folder')+'<select id="md_j">'+projOptions+'</select></label>'+
      '<label class="fl">'+I('folder')+'<select id="md_cat">'+categoryOptions(t.p,t.cat)+'</select></label>'+
      '<label class="fl">'+I('rep')+'<select id="md_r">'+[['none','بدون تکرار'],['day','هر روز'],['week','هر هفته'],['month','هر ماه'],['year','هر سال']].map(o=>'<option value="'+o[0]+'" '+((t.rep||'none')===o[0]?'selected':'')+'>'+o[1]+'</option>').join('')+'</select></label>'+
      '<label class="fl">'+I('clock')+'<select id="md_t"><option value="0">بدون ساعت</option><option value="1" '+(t.st?'selected':'')+'>تعیین ساعت</option></select></label>'+
      '<div id="tmrow" class="f2" style="grid-column:span 2;display:'+(t.st?'grid':'none')+'"><label class="fl">شروع<input id="md_s" type="time" value="'+esc(t.st||'')+'"></label><label class="fl">پایان<input id="md_e" type="time" value="'+esc(t.en||'')+'"></label></div></div>'+
      '<textarea id="md_n" placeholder="جزئیات، لینک‌ها و یادداشت کار...">'+esc(t.n||'')+'</textarea>'+
      '<label class="fl">'+I('clip')+'<span>پیوست فایل</span><input id="md_files" type="file" multiple hidden></label><div id="md_file_names" class="hint"></div><button type="button" class="sel" id="md_record">ضبط صدا</button><span id="md_record_status" class="hint"></span>'+
      '<button class="btn big" id="ad">'+I('check')+(id?'ذخیره تغییرات':'افزودن کار')+'</button>';
    modal(form);
    const f=q('#md_files'),names=q('#md_file_names');
    if(f)f.onchange=()=>{names.textContent=Array.from(f.files).map(x=>x.name).join('، ')};
    let recorder=null,mediaStream=null,chunks=[];
    const recordButton=q('#md_record'),recordStatus=q('#md_record_status');
    if(recordButton)recordButton.onclick=async()=>{
      if(recorder&&recorder.state==='recording'){recorder.stop();return}
      try{
        if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia||!window.MediaRecorder)throw new Error('unsupported');
        mediaStream=await navigator.mediaDevices.getUserMedia({audio:true});chunks=[];recorder=new MediaRecorder(mediaStream);
        recorder.ondataavailable=e=>{if(e.data&&e.data.size)chunks.push(e.data)};
        recorder.onstop=()=>{const blob=new Blob(chunks,{type:recorder.mimeType||'audio/webm'});pendingUploads.push(new File([blob],'Ravand-recording-'+Date.now()+'.webm',{type:blob.type}));recordStatus.textContent='صدای ضبط‌شده آمادهٔ ذخیره است';recordButton.textContent='ضبط مجدد';mediaStream.getTracks().forEach(t=>t.stop());mediaStream=null};
        recorder.start();recordButton.textContent='پایان ضبط';recordStatus.textContent='در حال ضبط...';
      }catch(err){toast('دسترسی به میکروفون ممکن نیست؛ مجوز ضبط صدا را بررسی کن')}
    };
    const closeButton=q('#x');if(closeButton)closeButton.onclick=()=>{if(recorder&&recorder.state==='recording')recorder.stop();close()};
    q('#md_t').onchange=e=>q('#tmrow').style.display=e.target.value==='1'?'grid':'none';
    q('#md_j').onchange=e=>{const cat=q('#md_cat');if(cat)cat.innerHTML=categoryOptions(e.target.value,'');};
    q('#ad').onclick=async()=>{
      const title=q('#mt').value.trim();if(!title){q('#mt').focus();return}
      const date=q('#md_d').value,repeat=q('#md_r').value,on=q('#md_t').value==='1',start=on?q('#md_s').value:'',end=on?q('#md_e').value:'';
      if(on&&!start){toast('ساعت شروع را وارد کن');return}
      if(end&&end<=start){toast('ساعت پایان باید بعد از شروع باشد');return}
      const data={t:title,p:q('#md_j').value,cat:q('#md_cat').value,pr:q('#md_p').value,day:date===''?(repeat!=='none'?0:null):Number(date),rep:repeat,st:start,en:end,tm:start?fa(start)+(end?' – '+fa(end):''):'',n:q('#md_n').value.trim()};
      if(id)Object.assign(t,data);else{data.id=Date.now()+Math.floor(Math.random()*1000);data.done=false;data.files=[];S.tasks.unshift(data)}
      const target=id?t:S.tasks[0],files=Array.from(f.files||[]).concat(pendingUploads.splice(0));
      for(const file of files){
        if(file.size>26214400){toast('فایل '+file.name+' بزرگ‌تر از ۲۵ مگابایت است');continue}
        const fid='f'+Date.now()+Math.random().toString(16).slice(2);
        try{await putFile(fid,file);target.files.push({id:fid,name:file.name,type:file.type,size:file.size,sizeLabel:(file.size/1024).toFixed(0)+' KB'})}catch(e){toast('ذخیرهٔ پیوست ناموفق بود')}
      }
      close();save();persistLegacy();render();
    };
  };

  window.newProj=function(editId){
    const p=editId?S.projects.find(x=>idEq(x.id,editId)):{id:'',n:'',d:'',c:'#2de2b4',startISO:'',start:'',dueISO:'',due:'',st:'act',archived:false,milestones:[],star:false,categories:[]};
    if(!p)return;
    const dueOffset=p.dueISO?offsetFromISO(p.dueISO):null,startOffset=p.startISO?offsetFromISO(p.startISO):null;
    const startOpts='<option value="">بدون تاریخ شروع</option>'+(startOffset!=null&&(startOffset< -30||startOffset>335)?'<option value="'+startOffset+'" selected>'+esc(dateLabel(startOffset))+'</option>':'')+Array.from({length:366},(_,i)=>i-30).map(n=>'<option value="'+n+'" '+(startOffset===n?'selected':'')+'>'+esc(dateLabel(n))+'</option>').join('');
    const dueOpts='<option value="">بدون مهلت</option>'+(dueOffset!=null&&(dueOffset< -30||dueOffset>335)?'<option value="'+dueOffset+'" selected>'+esc(dateLabel(dueOffset))+'</option>':'')+Array.from({length:366},(_,i)=>i-30).map(n=>'<option value="'+n+'" '+(dueOffset===n?'selected':'')+'>'+esc(dateLabel(n))+'</option>').join('');
    modal('<h2>'+(editId?'ویرایش پروژه':'پروژه جدید')+'<button id="x">'+I('x')+'</button></h2><input id="pn" value="'+esc(p.n)+'" placeholder="نام پروژه"><textarea id="pd" placeholder="توضیحات پروژه">'+esc(p.d||'')+'</textarea><div class="f2"><label class="fl">وضعیت<select id="pStatus"><option value="act">فعال</option><option value="done">تکمیل‌شده</option><option value="pause">متوقف</option></select></label><label class="fl">'+I('cal')+'<select id="pStart">'+startOpts+'</select></label><label class="fl">'+I('cal')+'<select id="pDue">'+dueOpts+'</select></label><label class="fl">رنگ<select id="pc"><option value="#2de2b4">سبز</option><option value="#9b7bff">بنفش</option><option value="#3b9bff">آبی</option><option value="#f5b23c">نارنجی</option><option value="#35d46b">سبز روشن</option></select></label></div><button class="btn big" id="ap">ذخیره پروژه</button>');
    if(p.c&&!Array.from(q('#pc').options).some(o=>o.value===p.c)){const current=document.createElement('option');current.value=p.c;current.textContent='رنگ فعلی';q('#pc').appendChild(current)}q('#pc').value=p.c||'#2de2b4';q('#pStatus').value=p.st||'act';
    q('#ap').onclick=()=>{
      const name=q('#pn').value.trim();if(!name){q('#pn').focus();return}
      const startOff=q('#pStart').value,dueOff=q('#pDue').value,startISO=startOff===''?'':dayISO(Number(startOff)),dueISO=dueOff===''?'':dayISO(Number(dueOff));
      if(startOff!==''&&dueOff!==''&&Number(dueOff)<Number(startOff)){toast('مهلت پایان نمی‌تواند قبل از تاریخ شروع باشد');return}
      const start=startOff===''?'':dateLabel(Number(startOff)),due=dueOff===''?'بدون مهلت':dateLabel(Number(dueOff));
      const data={n:name,d:q('#pd').value.trim(),par:'',c:q('#pc').value,start,startISO,due,dueISO,ic:'folder',st:q('#pStatus').value,categories:Array.isArray(p.categories)?p.categories:[]};
      if(editId)Object.assign(p,data);else{data.id='p'+Date.now();data.createdAt=Date.now();data.archived=false;data.milestones=[];data.categories=[{id:'cat-design',n:'طراحی رابط',c:'#f5b23c'},{id:'cat-dev',n:'توسعه',c:'#3b9bff'},{id:'cat-test',n:'آزمایش',c:'#35d46b'},{id:'cat-release',n:'انتشار',c:'#9b7bff'}];S.projects.push(data);S.kb[data.id]=DEFSEC();S.pid=data.id}
      close();save();persistLegacy();render();
    };
  };
  function categoryForm(editId){
    const p=project(S.pid);if(!p.id)return;
    p.categories=p.categories||[];
    const c=editId?p.categories.find(x=>String(x.id)===String(editId)):{id:'',n:'',d:'',c:'#3b9bff'};
    if(!c)return;
    modal('<h2>'+(editId?'ویرایش دسته‌بندی':'دسته‌بندی جدید')+'<button id="x">'+I('x')+'</button></h2><input id="catName" maxlength="80" value="'+esc(c.n)+'" placeholder="نام دسته‌بندی"><textarea id="catDesc" placeholder="توضیحات دسته‌بندی">'+esc(c.d||'')+'</textarea><label class="fl">رنگ<select id="catColor"><option value="#f5b23c">نارنجی</option><option value="#3b9bff">آبی</option><option value="#35d46b">سبز</option><option value="#9b7bff">بنفش</option><option value="#ff4d5e">قرمز</option></select></label><button class="btn big" id="catSave">ذخیره دسته‌بندی</button>');
    if(!Array.from(q('#catColor').options).some(o=>o.value===c.c)){const o=document.createElement('option');o.value=c.c||'#3b9bff';o.textContent='رنگ فعلی';q('#catColor').appendChild(o)}q('#catColor').value=c.c||'#3b9bff';
    q('#catSave').onclick=()=>{const name=q('#catName').value.trim();if(!name){q('#catName').focus();return}
      if(editId)Object.assign(c,{n:name,d:q('#catDesc').value.trim(),c:q('#catColor').value});
      else p.categories.push({id:'cat'+Date.now()+Math.floor(Math.random()*1000),n:name,d:q('#catDesc').value.trim(),c:q('#catColor').value});
      close();save();persistLegacy();render();
    };
  }
  async function exportBackup(){
    try{
      await dbReady;const files=[];
      for(const t of S.tasks)for(const f of t.files||[]){const blob=await getFile(f.id);if(blob){const bytes=new Uint8Array(await blob.arrayBuffer());let bin='';for(let i=0;i<bytes.length;i+=0x8000)bin+=String.fromCharCode(...bytes.subarray(i,i+0x8000));files.push({id:f.id,name:f.name,type:f.type||blob.type,size:f.size||blob.size,data:btoa(bin)})}}
      const payload={format:'ravand-backup',version:2,createdAt:new Date().toISOString(),state:S,files};
      const blob=new Blob([JSON.stringify(payload)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');
      a.href=url;a.download='Ravand-backup-'+new Date().toISOString().slice(0,10)+'.json';a.click();URL.revokeObjectURL(url);toast('نسخهٔ پشتیبان آماده شد');
    }catch(e){console.error(e);toast('ساخت نسخهٔ پشتیبان انجام نشد')}
  }
  async function importBackup(file){
    if(!file)return;
    try{
      const data=JSON.parse(await file.text());
      if(data.format!=='ravand-backup'||!Array.isArray(data.files))throw new Error('invalid');
      if(!confirm('بازیابی، اطلاعات فعلی را جایگزین می‌کند. ادامه می‌دهی؟'))return;
      await dbReady;
      for(const f of data.files){if(!f||typeof f.id!=='string'||typeof f.data!=='string')continue;const bin=atob(f.data),bytes=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);await putFile(f.id,new Blob([bytes],{type:f.type||'application/octet-stream'}))}
      if(data.version===2&&data.state&&Array.isArray(data.state.tasks)&&Array.isArray(data.state.projects)){
        S={...S,...data.state};normalizeProjectModel();
      }else if(data.version===1&&data.data&&Array.isArray(data.data.tasks)&&Array.isArray(data.data.projects)){
        const projects=data.data.projects.filter(p=>p&&p.id).map(p=>{let due='',start='';try{if(p.dueDate)due=new Intl.DateTimeFormat('fa-IR-u-ca-persian',{day:'numeric',month:'long',year:'numeric'}).format(new Date(p.dueDate+'T12:00:00'));if(p.startDate)start=new Intl.DateTimeFormat('fa-IR-u-ca-persian',{day:'numeric',month:'long',year:'numeric'}).format(new Date(p.startDate+'T12:00:00'))}catch(e){}return{id:String(p.id),n:p.name||'پروژه',d:p.description||'',c:p.color||'#4386c6',ic:'folder',start,startISO:p.startDate||'',due,dueISO:p.dueDate||'',par:p.par||'',st:p.ravandStatus||'act',archived:!!p.archived,createdAt:p.createdAt||Date.now(),milestones:Array.isArray(p.milestones)?p.milestones:[],star:!!p.star}}); 
        const tasks=data.data.tasks.filter(t=>t&&typeof t.t==='string').map(t=>({id:t.id||Date.now()+Math.random(),t:t.t,p:t.proj&&t.proj!=='inbox'?t.proj:'',pr:({1:'high',2:'mid',3:'low',4:'none'})[+t.p]||'none',day:offsetFromISO(t.date),st:t.st||'',en:t.en||'',tm:t.tm||'',rep:repNew[t.rep]||'none',done:!!t.done,n:t.n||'',files:Array.isArray(t.files)?t.files:[],dm:t.dm||{}}));
        S={...S,tasks,projects,view:({inbox:'all'}[data.data.view]||(['today','upcoming','calendar','projects','settings'].includes(data.data.view)?data.data.view:'home'))};normalizeProjectModel();
        if(projects.some(p=>p.id===String(data.data.view))){S.pid=String(data.data.view);S.view='proj'}
      }else throw new Error('unsupported backup');
      save();persistLegacy();render();toast('بازیابی با موفقیت انجام شد');
    }catch(e){console.error(e);toast('فایل پشتیبان معتبر نیست یا بازیابی ناموفق بود')}
  }
  async function resetAppData(){
    if(!confirm('همهٔ کارها، پروژه‌ها، یادداشت‌ها و فایل‌های پیوست پاک شوند؟'))return;
    try{await dbReady;if(fileDB)await dbAction('readwrite',s=>s.clear());fileMem.clear()}catch(e){}
    S.tasks=[];S.projects=[];S.nts=[];S.kb={};S.ex=[];S.fm={};S.theme='dark';S.view='home';S.pid='';S.day=0;S.cd=0;S.pr={n:'',a:0};
    try{localStorage.removeItem('rv1');localStorage.removeItem('karha-v1');localStorage.removeItem('karha-theme')}catch(e){}
    save();persistLegacy();render();toast('برنامه بازنشانی شد');
  }
  async function manualUpdate(button){
    if(button.disabled)return;
    button.disabled=true;const label=button.textContent;button.textContent='در حال بررسی...';
    const current=Number(document.querySelector('meta[name="ravand-version"]')?.content||0);
    try{
      const response=await fetch('https://abolfazl0086.github.io/Ravand/app.html?manual='+Date.now(),{cache:'no-store'});
      if(!response.ok)throw new Error('network');
      const html=await response.text(),m=html.match(/name="ravand-version"\s+content="(\d+)"/),remote=m?Number(m[1]):0;
      if(!remote||html.length<5000||!html.includes('</html>'))throw new Error('invalid');
      const rejected=Number(localStorage.getItem('ravand-ota-bad')||0);
      if(remote>current&&remote>rejected){
        try{localStorage.setItem('ravand-ota-prev-html',document.documentElement.outerHTML);localStorage.setItem('ravand-ota-html',html);localStorage.setItem('ravand-ota-v',String(remote));localStorage.setItem('ravand-ota-boot','1')}catch(e){throw e}
        document.open();document.write(html);document.close();return;
      }
      toast(remote===current?'برنامه به‌روز است':'نسخهٔ فعلی از نسخهٔ منتشرشده جدیدتر است');
    }catch(e){toast('بررسی بروزرسانی انجام نشد؛ اتصال اینترنت را بررسی کن')}
    finally{if(document.contains(button)){button.disabled=false;button.textContent=label}}
  }

  const baseRender=window.render;
  window.render=function(){
    baseRender();
    if(S.view==='all')q('#main').innerHTML=allTasksPage();
    else if(S.view==='settings')q('#main').innerHTML=settingsPage();
    else if(S.view==='tags')q('#main').innerHTML=tagsPage();
    else if(S.view==='upcoming')q('#main').innerHTML=upcomingPage();
    persistLegacy();
  };
  const originalBind=window.bind;
  window.bind=function(){originalBind();};
  document.addEventListener('click',async e=>{
    const b=e.target.closest('button');if(!b)return;
    if(b.dataset.taskDelete){const t=S.tasks.find(x=>idEq(x.id,b.dataset.taskDelete));if(t){for(const f of t.files||[])await delFile(f.id);S.tasks=S.tasks.filter(x=>!idEq(x.id,b.dataset.taskDelete));save();persistLegacy();render()}return}
    if(b.dataset.taskToggle){
      e.preventDefault();const t=S.tasks.find(x=>idEq(x.id,b.dataset.taskToggle));if(!t)return;
      const day=b.dataset.day===''?null:Number(b.dataset.day);
      if(t.rep&&t.rep!=='none'&&day!=null){t.dm=t.dm||{};const key=S.d0+day;t.dm[key]=!t.dm[key];}
      else t.done=!t.done;
      save();persistLegacy();render();return;
    }
    if(b.dataset.note){const id=String(b.dataset.note);expandedNotes.has(id)?expandedNotes.delete(id):expandedNotes.add(id);render();return}
    if(b.dataset.att){const id=String(b.dataset.att);expandedFiles.has(id)?expandedFiles.delete(id):expandedFiles.add(id);render();return}
    if(b.dataset.pstar){const p=project(b.dataset.pstar);p.star=!p.star;save();persistLegacy();render();return}
    if(b.dataset.pedit){window.newProj(b.dataset.pedit);return}
    if(b.dataset.catAdd){categoryForm();return}
    if(b.dataset.catEdit){categoryForm(b.dataset.catEdit);return}
    if(b.dataset.catDelete){const p=project(S.pid),id=String(b.dataset.catDelete);if(confirm('این دسته‌بندی حذف شود؟ کارهای آن به «بدون دسته‌بندی» منتقل می‌شوند.')){p.categories=(p.categories||[]).filter(c=>String(c.id)!==id);S.tasks.forEach(t=>{if(String(t.p)===String(p.id)&&String(t.cat||'')===id)t.cat=''});save();persistLegacy();render()}return}
    if(b.dataset.catNew){S.taskCat=b.dataset.catNew==='__none'?'':b.dataset.catNew;window.tform(null,0);S.taskCat='';return}
    if(b.dataset.ptfilter){S.ptf=b.dataset.ptfilter;render();return}
    if(b.dataset.allfilter){S.allFilter=b.dataset.allfilter;render();return}
    if(b.dataset.parchive){const p=S.projects.find(x=>idEq(x.id,b.dataset.parchive));if(p){p.archived=!p.archived;render();toast(p.archived?'پروژه بایگانی شد':'پروژه بازگردانی شد')}return}
    if(b.dataset.pdelete){const p=S.projects.find(x=>idEq(x.id,b.dataset.pdelete));if(p&&confirm('پروژه «'+p.n+'» حذف شود؟ کارهای آن به بدون پروژه منتقل می‌شوند.')){S.tasks.forEach(t=>{if(String(t.p)===String(p.id)){t.p='';t.cat=''}});S.projects=S.projects.filter(x=>String(x.id)!==String(p.id));delete S.kb[p.id];render()}return}
    if(b.dataset.mnew){
      const p=project(S.pid),offset=0;
      modal('<h2>مرحله جدید<button id="x">'+I('x')+'</button></h2><input id="mn" placeholder="عنوان مرحله"><select id="mdate">'+Array.from({length:366},(_,i)=>i-30).map(n=>'<option value="'+n+'">'+esc(dateLabel(n))+'</option>').join('')+'</select><button class="btn big" id="msave">افزودن مرحله</button>');
      q('#msave').onclick=()=>{const title=q('#mn').value.trim();if(!title)return;const day=Number(q('#mdate').value);p.milestones=p.milestones||[];p.milestones.push({id:'m'+Date.now(),title,date:dayISO(day),dateLabel:dateLabel(day),done:false});close();render()};return;
    }
    if(b.dataset.mdone){const p=project(S.pid),m=(p.milestones||[]).find(x=>idEq(x.id,b.dataset.mdone));if(m)m.done=!m.done;render();return}
    if(b.dataset.mdelete){const p=project(S.pid);p.milestones=(p.milestones||[]).filter(x=>!idEq(x.id,b.dataset.mdelete));render();return}
    if(b.dataset.notify||(b.classList&&b.classList.contains('bell'))){notifications();return}
    if(b.dataset.themeToggle){S.theme=S.theme==='dark'?'light':'dark';document.documentElement.dataset.theme=S.theme;save();render();return}
    if(b.id==='backup'){await exportBackup();return}
    if(b.id==='restoreBtn'){q('#restoreFile').click();return}
    if(b.id==='restoreFile')return;
    if(b.id==='resetApp'){q('#resetModal').hidden=false;q('#resetModal').classList.add('on');return}
    if(b.id==='resetCancel'){q('#resetModal').hidden=true;q('#resetModal').classList.remove('on');return}
    if(b.id==='resetConfirm'){q('#resetModal').hidden=true;q('#resetModal').classList.remove('on');await resetAppData();return}
    if(b.id==='manualUpdate'){await manualUpdate(b);return}
    if(b.id==='addsec'){addS();return}
  });
  document.addEventListener('change',e=>{
    const t=e.target;
    if(t.id==='restoreFile'){importBackup(t.files&&t.files[0]);t.value='';return}
    if(t.id==='ps'){S.pst=t.value;render();return}if(t.id==='projectSort'){S.projectSort=t.value;render();return}
    if(t.id==='pDue'||t.id==='md_d')return;
    if(t.dataset.fileAdd){
      const task=S.tasks.find(x=>idEq(x.id,t.dataset.fileAdd));if(!task)return;
      Array.from(t.files||[]).forEach(async f=>{if(f.size>26214400){toast('فایل '+f.name+' بزرگ‌تر از ۲۵ مگابایت است');return}const fid='f'+Date.now()+Math.random().toString(16).slice(2);await putFile(fid,f);task.files=task.files||[];task.files.push({id:fid,name:f.name,type:f.type,size:f.size});save();render()});
    }
  });
  document.addEventListener('input',e=>{
    if(e.target.dataset.taskNote){const t=S.tasks.find(x=>idEq(x.id,e.target.dataset.taskNote));if(t){t.n=e.target.value;save();persistLegacy()}}
    if(e.target.id==='pq'){S.pq=e.target.value;const pos=e.target.selectionStart;render();const n=q('#pq');if(n){n.focus();n.setSelectionRange(pos,pos)}}
  });
  document.addEventListener('click',async e=>{
    const b=e.target.closest('button');if(!b)return;
    if(b.dataset.fileOpen){
      const fid=b.dataset.fileOpen,blob=await getFile(fid);if(!blob){toast('فایل پیدا نشد');return}
      const owner=S.tasks.find(t=>(t.files||[]).some(f=>f.id===fid)),meta=owner&&(owner.files||[]).find(f=>f.id===fid),name=meta&&meta.name||'پیوست',type=(meta&&meta.type)||blob.type||'',ext=name.split('.').pop().toLowerCase(),url=URL.createObjectURL(blob);
      let body='';
      if(type.startsWith('image/'))body='<img src="'+url+'" alt="'+esc(name)+'" style="display:block;max-width:100%;max-height:65vh;margin:auto;border-radius:12px">';
      else if(type.startsWith('audio/'))body='<audio controls src="'+url+'" style="width:100%"></audio>';
      else if(type.startsWith('video/'))body='<video controls src="'+url+'" style="width:100%;max-height:65vh"></video>';
      else if(type==='application/pdf'||ext==='pdf')body='<iframe src="'+url+'" title="'+esc(name)+'" style="width:100%;height:65vh;border:0;border-radius:10px"></iframe>';
      else if(type.startsWith('text/')||['txt','md','json','js','ts','py','java','cpp','h','hpp','css','html','xml','csv','log'].includes(ext)){const text=await blob.text();body='<pre style="direction:auto;white-space:pre-wrap;max-height:60vh;overflow:auto;background:var(--card2);padding:12px;border-radius:10px">'+esc(text.slice(0,150000))+'</pre>'}
      else body='<p>پیش‌نمایش این نوع فایل درون برنامه در دسترس نیست.</p>';
      modal('<h2>'+esc(name)+'<button id="x">'+I('x')+'</button></h2>'+body+'<div class="row"><a class="btn" href="'+url+'" download="'+esc(name)+'">دانلود فایل</a></div>');
      const closeButton=q('#x');if(closeButton)closeButton.onclick=()=>{URL.revokeObjectURL(url);close()};
      return;
    }
    if(b.dataset.fileRemove){const parts=b.dataset.fileRemove.split('|'),task=S.tasks.find(x=>idEq(x.id,parts[0]));if(task){task.files=(task.files||[]).filter(f=>f.id!==parts[1]);await delFile(parts[1]);render()}}
  });
  document.addEventListener('dragover',e=>{if(e.target.closest&&e.target.closest('[data-drop]'))e.preventDefault()});
  document.addEventListener('drop',e=>{
    const zone=e.target.closest&&e.target.closest('[data-drop]');if(!zone)return;e.preventDefault();
    const task=S.tasks.find(t=>idEq(t.id,zone.dataset.drop));if(!task)return;
    Array.from(e.dataTransfer.files||[]).forEach(async file=>{if(file.size>26214400){toast('فایل '+file.name+' بزرگ‌تر از ۲۵ مگابایت است');return}const fid='f'+Date.now()+Math.random().toString(16).slice(2);await putFile(fid,file);task.files=task.files||[];task.files.push({id:fid,name:file.name,type:file.type,size:file.size});save();render()});
  });
  const oldTheme=localStorage.getItem('karha-theme');
  if(oldTheme==='light'||oldTheme==='dark'){S.theme=oldTheme;document.documentElement.dataset.theme=oldTheme}
  window.render();
  try{localStorage.removeItem('ravand-ota-boot')}catch(e){}
})();