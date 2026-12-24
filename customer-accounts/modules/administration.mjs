import {date,fail} from './core.mjs';
import {movements,daysBetween} from './ledger.mjs';
import {chequeStatus} from './collections.mjs';

// Local attribution and a future authorization contract, NOT authentication.
// Browser-local state, roles, clocks and identifiers can be changed by the
// device user. A server implementation must resolve actor and role itself.
export const LOCAL_ACTOR_AUTHORITY='local-attribution';
const permissions=Object.freeze({
 owner:['*'],
 manager:['read','catalog.customer.save','catalog.product.save','sales.create','sales.edit','sales.void','sales.return','payment.post','payment.allocate','payment.reverse','cheque.receive','cheque.clear','cheque.return','cheque.cancel','treasury.account.create','treasury.account.archive','treasury.source.map','treasury.transfer','treasury.adjust','treasury.reconcile','credit.adjust','plan.save','plan.cancel','period.close','settings.update','data.import'],
 accountant:['read','catalog.customer.save','sales.create','sales.return','payment.post','payment.allocate','payment.reverse','cheque.receive','cheque.clear','cheque.return','cheque.cancel','treasury.account.create','treasury.source.map','treasury.transfer','treasury.adjust','treasury.reconcile','credit.adjust','plan.save','plan.cancel','period.close'],
 operator:['read','sales.create','payment.post','cheque.receive','plan.save'],
 viewer:['read']
});
const knownActions=new Set(Object.values(permissions).flat().filter(s=>s!=='*'));
const token=(v,label)=>{if(typeof v!=='string'||!v.trim()||v!==v.trim()||v.length>160||/[\u0000-\u001f\u007f]/.test(v))fail(label+' غير صالح');return v};
const stamp=value=>{
 const s=typeof value==='string'?value:value instanceof Date?value.toISOString():null;
 if(!s||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(s)||Number.isNaN(Date.parse(s))||new Date(s).toISOString()!==s)fail('وقت تسجيل غير صالح');
 return s;
};
const clockDay=recordedAt=>new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(recordedAt));
const normalizeActor=actor=>{
 if(!actor||!Object.hasOwn(permissions,actor.role))fail('دور المستخدم غير صالح');
 return {id:token(actor.id,'معرف المنفذ'),role:actor.role,authority:LOCAL_ACTOR_AUTHORITY};
};
export function assertRoleAllows(actor,action){
 const a=normalizeActor(actor);
 if(!knownActions.has(action)||!(permissions[a.role].includes('*')||permissions[a.role].includes(action)))fail('هذه العملية غير متاحة لهذا الدور');
 return a;
}

const blank=()=>({version:1,closes:[],audit:[]});
const reg=db=>db.administration===undefined?blank():db.administration;
const unique=(rows,id)=>{if(rows.some(x=>x.id===id))fail('رقم العملية مسجل بالفعل')};
const json=v=>JSON.stringify(canonical(v));
function canonical(v){
 if(Array.isArray(v))return v.map(canonical);
 if(v!==null&&typeof v==='object')return Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])]));
 return v;
}
const same=(a,b)=>json(a)===json(b);
const within=(rows,through,field='date')=>(rows||[]).filter(r=>date(r[field])<=through);
const ordered=(rows,key='id')=>rows.sort((a,b)=>String(a[key]).localeCompare(String(b[key]),'en')||json(a).localeCompare(json(b),'en'));
const pick=(row,keys)=>Object.fromEntries(keys.filter(k=>row[k]!==undefined).map(k=>[k,structuredClone(row[k])]));
const safeInt=(n)=>{if(!Number.isSafeInteger(n))fail('إجمالي تاريخي غير صالح');return n};
const plus=(a,b)=>safeInt(a+b);

// Close snapshots omit contact details and freeform notes. The transition
// guard also compares the complete historical document (including notes),
// transiently, and prevents even a non-financial edit to a closed invoice.
const documentFields=['id','customerId','customerName','customerType','date','due','status','taxRate','subtotal','discount','net','tax','total','amount','invoiceId','method','number','bank','representativeId','representativeName','reference','debit','credit','allocations','unapplied'];
const lineFields=['id','lineId','productId','name','qty','price','discountRate','gross','discount','net','tax','total','amount'];
const cleanDocument=r=>{
 const out=pick(r,documentFields);
 if(Array.isArray(r.lines))out.lines=r.lines.map(l=>pick(l,lineFields));
 return out;
};
const cleanEvent=e=>pick(e,['id','status','date','allocations','unapplied']);
function financialSources(db,through,privateComparison=false){
 const doc=r=>privateComparison?structuredClone(r):cleanDocument(r);
 const rows=name=>ordered(within(db[name],through).map(doc));
 const out={
  openings:ordered((db.customers||[]).filter(c=>c.opening!==0&&date(c.start)<=through).map(c=>({id:c.id,start:c.start,opening:c.opening}))),
  invoices:rows('invoices'),receipts:rows('receipts'),returns:rows('returns'),adjustments:rows('adjustments'),
  cheques:ordered(within(db.cheques,through).map(r=>({...doc(r),events:within(r.events,through).map(e=>privateComparison?structuredClone(e):cleanEvent(e))}))),
  payments:ordered(within(db.customerPayments,through).map(r=>({...doc(r),applications:within(r.applications,through).map(e=>privateComparison?structuredClone(e):cleanEvent(e)),reversed:r.reversed&&date(r.reversed.date)<=through?(privateComparison?structuredClone(r.reversed):cleanEvent(r.reversed)):null}))),
  plans:ordered(within(db.paymentPlans,through,'createdOn').map(p=>privateComparison?structuredClone(p):pick(p,['id','invoiceId','customerId','customerName','invoiceDate','invoiceTotal','createdOn','supersedes','state','baselineOutstanding','installments']))),
  versions:ordered((db.versions||[]).filter(v=>v.document&&date(v.document.date)<=through).map(v=>({action:v.action,at:v.at,document:doc(v.document)})),'at')
 };
 // Explicit, dated treasury extension: later assignment or reconciliation
 // remains possible; it must not be inserted into an already closed period.
 // Account archival is an operational status (not a historical posting).
 const t=db.treasury||{};
 out.treasury={
  accounts:ordered(within(t.accounts,through,'openedOn').map(a=>pick(a,['id','name','kind','openedOn','opening']))),
  sourceLinks:ordered(within(t.sourceLinks,through,'assignedOn').map(l=>privateComparison?structuredClone(l):pick(l,['sourceKey','accountId','assignedOn','fingerprint'])),'sourceKey'),
  operations:ordered(within(t.operations,through).map(o=>privateComparison?structuredClone(o):pick(o,['id','kind','date','accountId','fromAccountId','toAccountId','amount']))),
  reconciliations:ordered(within(t.reconciliations,through,'checkedOn').map(r=>privateComparison?structuredClone(r):pick(r,['id','movementId','accountId','statementDate','checkedOn','amount'])))
 };
 return out;
}
function periodSnapshot(db,through){
 const rows=movements(db,null,through).map(r=>{const o=pick(r,['id','date','customerId','type','debit','credit','face','reference']);for(const k of ['debit','credit','face'])safeInt(o[k]);return o});
 // Project the canonical dated ledger once. This avoids rebuilding all
 // movements separately for every invoice/customer on each local commit.
 let debits=0,credits=0,sales=0,returns=0,collections=0;
 const byCustomer=new Map(),byInvoice=new Map();
 const invKey=(customerId,reference)=>JSON.stringify([customerId,reference]);
 for(const r of rows){
  debits=plus(debits,r.debit);credits=plus(credits,r.credit);
  const delta=plus(r.debit,-r.credit);
  byCustomer.set(r.customerId,plus(byCustomer.get(r.customerId)||0,delta));
  if(r.type!=='فاتورة مبيعات'&&r.reference){
   const key=invKey(r.customerId,r.reference);byInvoice.set(key,plus(byInvoice.get(key)||0,delta));
  }
  if(r.type==='فاتورة مبيعات')sales=plus(sales,r.debit);
  if(r.type==='مرتجع مبيعات')returns=plus(returns,r.credit);
  if(['تحصيل','تحصيل ورقة قبض'].includes(r.type))collections=plus(collections,r.credit);
  if(['ارتداد ورقة قبض','عكس تحصيل'].includes(r.type))collections=plus(collections,-r.debit);
 }
 const balances=ordered([...byCustomer].filter(([,balance])=>balance!==0).map(([id,balance])=>({id,balance})));
 if(balances.some(c=>!(db.customers||[]).some(x=>x.id===c.id))||balances.reduce((n,c)=>plus(n,c.balance),0)!==plus(debits,-credits))fail('رصيد الإغلاق لا يطابق الحركات');
 const invoiceAging=ordered(within(db.invoices,through).filter(i=>i.status==='posted').map(i=>({id:i.id,customerId:i.customerId,date:i.date,due:i.due,total:safeInt(i.total),open:plus(i.total,byInvoice.get(invKey(i.customerId,i.id))||0),late:safeInt(daysBetween(i.due,through))})));
 const totals={
  sales,returns,collections,
  debt:balances.reduce((n,c)=>plus(n,Math.max(0,c.balance)),0),
  credit:balances.reduce((n,c)=>plus(n,Math.max(0,-c.balance)),0),
  open:invoiceAging.filter(i=>i.open>0).length,
  overdue:invoiceAging.filter(i=>i.open>0&&i.late>0).reduce((n,i)=>plus(n,i.open),0),
  pending:within(db.cheques,through).filter(c=>chequeStatus(c,through)==='received').reduce((n,c)=>plus(n,c.amount),0)
 };
 return {basis:'recorded-projection-at-close',through,documents:financialSources(db,through),movements:rows,totals:{...totals,debits,credits,netReceivable:plus(debits,-credits)},balances,invoiceAging};
}
export function closedThrough(db){return reg(db).closes.at(-1)?.through||null}
export function assertPeriodOpen(db,dates){
 const through=closedThrough(db);
 const values=Array.isArray(dates)?dates:[dates];
 if(!values.length)fail('يجب تحديد تواريخ العملية');
 for(const value of values){const day=date(value);if(through&&day<=through)fail('الفترة مغلقة حتى '+through+'؛ سجل التصحيح بتاريخ فترة مفتوحة')}
 return true;
}

function auditRow(input,recordedAt){
 const a=assertRoleAllows(input.actor,input.action);
 if(input.action==='read')fail('سجل العمليات مخصص للتغييرات فقط');
 const source=input.source;
 return {id:token(input.id,'رقم العملية'),actor:a,action:input.action,source:{kind:token(source?.kind,'نوع المستند'),id:token(source?.id,'رقم المستند'),date:date(source?.date)},recordedAt};
}
export function auditAction(db,input,{now=()=>new Date().toISOString()}={}){
 assertAdministrationState(db);
 if(input.action==='period.close')fail('استخدم إجراء إغلاق الفترة لتسجيل الإغلاق');
 const row=auditRow(input,stamp(now())),state=structuredClone(reg(db));
 unique(state.audit,row.id);state.audit.push(row);
 db.administration=state;
 return structuredClone(row);
}

export function closePeriod(db,input,{now=()=>new Date().toISOString()}={}){
 assertAdministrationState(db);
 const actor=assertRoleAllows(input.actor,'period.close'),through=date(input.through),recordedAt=stamp(now());
 if(through>clockDay(recordedAt))fail('لا يمكن إغلاق تاريخ مستقبلي');
 if(closedThrough(db)&&through<=closedThrough(db))fail('تاريخ الإغلاق يجب أن يلي آخر فترة مغلقة');
 const id=token(input.id,'رقم الإغلاق'),state=structuredClone(reg(db));
 unique(state.closes,id);
 const audit=auditRow({id:input.operationId,actor,action:'period.close',source:{kind:'period',id,date:through}},recordedAt);
 unique(state.audit,audit.id);
 const row={id,through,actor,recordedAt,operationId:audit.id,snapshot:periodSnapshot(db,through)};
 state.closes.push(row);state.audit.push(audit);
 db.administration=state;
 // Never return the stored object by reference.
 return structuredClone(row);
}
export function closedPeriod(db,id){
 const row=reg(db).closes.find(c=>c.id===id);
 return row?structuredClone(row):null;
}

export function assertAdministrationState(db){
 if(db.administration===undefined)return db;
 const state=db.administration;
 if(!state||state.version!==1||!Array.isArray(state.audit)||!Array.isArray(state.closes))fail('سجل الإدارة غير صالح');
 const auditIds=new Set(),closeIds=new Set(),closeOperations=new Set();
 for(const a of state.audit){
  const validated=auditRow(a,stamp(a.recordedAt));
  if(!same(validated,a)||auditIds.has(a.id))fail('سجل التدقيق غير صالح أو مكرر');
  auditIds.add(a.id);
 }
 let prev=null;
 for(const c of state.closes){
  const id=token(c.id,'رقم الإغلاق'),through=date(c.through),actor=assertRoleAllows(c.actor,'period.close'),at=stamp(c.recordedAt),operationId=token(c.operationId,'رقم العملية');
  if(closeIds.has(id)||closeOperations.has(operationId)||(prev&&through<=prev)||through>clockDay(at))fail('سجل إغلاق غير صالح أو مكرر');
  prev=through;closeIds.add(id);closeOperations.add(operationId);
  const linked=state.audit.find(a=>a.id===operationId);
  if(!linked||!same(linked,auditRow({id:operationId,actor,action:'period.close',source:{kind:'period',id,date:through}},at)))fail('تدقيق الإغلاق غير مطابق');
  // Recompute only the dated, protected source projection. Snapshot says
  // what was present at the recorded close, not what happened centuries ago
  // or before the local dataset was imported.
  if(!same(c,{id,through,actor,recordedAt:at,operationId,snapshot:periodSnapshot(db,through)}))fail('تغيرت مستندات أو أرصدة في فترة مغلقة');
 }
 if(state.audit.some(a=>a.action==='period.close'&&!closeOperations.has(a.id)))fail('سجل إغلاق دون مستند');
 return db;
}

// Call within the local-store transaction after the operation and before
// persistence. Import/restore must also go through this boundary. A trusted
// server will need to enforce the same guard independently of browser code.
export function assertAdministrationTransition(before,after){
 assertAdministrationState(before);assertAdministrationState(after);
 const old=reg(before),next=reg(after);
 for(const key of ['closes','audit']){
  if(next[key].length<old[key].length||!same(next[key].slice(0,old[key].length),old[key]))fail('السجل التاريخي لا يقبل الحذف أو التعديل');
 }
 const through=closedThrough(before);
 if(through&&!same(financialSources(before,through,true),financialSources(after,through,true)))fail('لا يمكن تعديل أو تأريخ حركة في فترة مغلقة');
 return after;
}
