// No network, credentials, runtime instructions or persistence.
export const STATUS={running:'قيد العمل',passed:'نجحت الفحوص',failed:'فشل فحص',blocked:'متوقف / مطلوب إجراء',done:'مكتمل'};
const isObj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const fields=(x,allowed)=>isObj(x)&&Object.keys(x).every(k=>allowed.includes(k));
const str=(s,n)=>typeof s==='string'&&s.trim().length>0&&s.length<=n;
const date=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,19)===s.slice(0,19);
const optional=(s,n)=>s===undefined||s===''||str(s,n);
export function safeLink(value){
  try{const u=new URL(value);return u.protocol==='https:'&&u.hostname==='github.com'&&!u.username&&!u.password&&!u.port&&!u.search&&!u.hash&&/^\/[\w.-]+\/[\w.-]+\/(?:pull\/\d+|actions\/runs\/\d+(?:\/job\/\d+)?|commit\/[a-f0-9]{7,40})$/.test(u.pathname)?u.href:null;}catch{return null;}
}
export function parseSnapshot(raw){
  if(typeof raw!=='string'||raw.length>1_000_000)throw Error('حجم السجل غير مدعوم');
  const x=JSON.parse(raw);
  if(!fields(x,['version','checkedAt','source','tasks'])||x.version!==1||!date(x.checkedAt)||!str(x.source,250)||!Array.isArray(x.tasks)||x.tasks.length>150)throw Error('صيغة السجل غير صالحة');
  const ids=new Set();
  for(const t of x.tasks){
    if(!fields(t,['id','title','actor','role','status','updatedAt','assignment','summary','steps','evidence'])||!str(t.id,120)||ids.has(t.id)||!str(t.title,220)||!str(t.actor,120)||!str(t.role,120)||!Object.hasOwn(STATUS,t.status)||!date(t.updatedAt)||Date.parse(t.updatedAt)>Date.parse(x.checkedAt)||!optional(t.assignment,2000)||!str(t.summary,2000)||!Array.isArray(t.steps)||t.steps.length>50||!Array.isArray(t.evidence)||t.evidence.length>20)throw Error('مهمة غير صالحة أو مكررة');
    ids.add(t.id);
    for(const step of t.steps)if(!fields(step,['at','title','result'])||!date(step.at)||Date.parse(step.at)>Date.parse(t.updatedAt)||!str(step.title,250)||!str(step.result,1500))throw Error('خطوة غير صالحة');
    for(const e of t.evidence)if(!fields(e,['label','url'])||!str(e.label,140)||!safeLink(e.url))throw Error('رابط دليل غير آمن');
  }
  return x;
}
export function selectTasks(tasks,{actor='',status='',search=''}={}){
  let q=search.trim().toLocaleLowerCase('ar');
  return tasks.filter(t=>(!actor||t.actor===actor)&&(!status||t.status===status)&&(!q||[t.title,t.actor,t.role,t.summary,t.assignment||'',...t.steps.map(s=>s.title+' '+s.result),...t.evidence.map(e=>e.label)].join(' ').toLocaleLowerCase('ar').includes(q))).sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt));
}
export function counts(tasks){return {total:tasks.length,...Object.fromEntries(Object.keys(STATUS).map(s=>[s,tasks.filter(t=>t.status===s).length]))}}
export const formatTime=s=>new Intl.DateTimeFormat('ar-EG-u-nu-latn',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Cairo'}).format(new Date(s));
