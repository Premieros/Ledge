import {cents,date,fail,text} from './core.mjs';

// Treasury is a projection of recorded financial sources, not a second AR
// posting path. Absent treasury state leaves existing data entirely unchanged.
// Mapping is explicit; legacy receipt and cheque movements remain unassigned.
const maxDay='9999-12-31';
const blank=()=>({accounts:[],sourceLinks:[],operations:[],reconciliations:[]});
const key=(kind,id,event)=>JSON.stringify(event===undefined?[kind,id]:[kind,id,event]);
const token=(v,label)=>{const s=text(v,label);if(s.length>200)fail(label+' أطول من المسموح');return s};
const reason=v=>{const s=token(v,'البيان');if(s.length<3)fail('البيان غير كافٍ');return s};
const plus=(a,b)=>cents(a+b);
const signed=v=>{const n=cents(v);if(n===0)fail('المبلغ يجب ألا يساوي صفرًا');return n};
const positive=v=>{const n=cents(v);if(n<=0)fail('المبلغ يجب أن يكون أكبر من صفر');return n};
const duplicate=(rows,id)=>{if(rows.some(x=>x.id===id))fail('الرقم مستخدم بالفعل')};
const account=(state,id)=>state.accounts.find(a=>a.id===id);
const validAccount=(state,id,day,active=false)=>{
 const a=account(state,id);if(!a||day<a.openedOn||(active&&!a.active))fail('اختر حساب خزينة أو بنك صالح للتاريخ');return a
};
const expectedType=(source)=>source.kind==='cheque'?'bank':source.method==='نقدي'?'cash':['تحويل','بطاقة'].includes(source.method)?'bank':null;

// Sources are document headers, not allocation slices or ledger rows. This
// ensures a multi-invoice receipt and later advance application cannot create
// more than one receipt in treasury; reversal uses the original account.
export function treasurySources(db){
 const found=new Map();
 const add=(kind,row,method,events)=>{
  const id=token(row.id,'رقم المستند'),sourceKey=key(kind,id);
  if(found.has(sourceKey))fail('مستند خزينة مكرر');
  const source={sourceKey,kind,id,date:date(row.date),amount:positive(row.amount),method:String(method??''),events};
  found.set(sourceKey,source);
 };
 for(const row of db.receipts) add('receipt',row,row.method,[{event:'posted',date:date(row.date),amount:positive(row.amount)}]);
 for(const row of db.customerPayments||[]){
  const events=[{event:'posted',date:date(row.date),amount:positive(row.amount)}];
  if(row.reversed){const at=date(row.reversed.date);if(at<row.date)fail('تاريخ عكس القبض غير صالح');events.push({event:'reversed',date:at,amount:-positive(row.amount)})}
  add('payment',row,row.method,events);
 }
 for(const row of db.cheques){
  let prior='received',at=date(row.date);const events=[];
  for(const e of row.events){
   const next=date(e.date);if(next<at||!({received:['cleared','returned','cancelled'],cleared:['returned']}[prior]||[]).includes(e.status))fail('حالة شيك غير صالحة');
   if(e.status==='cleared')events.push({event:'cleared',date:next,amount:positive(row.amount)});
   if(e.status==='returned'&&prior==='cleared')events.push({event:'returned',date:next,amount:-positive(row.amount)});
   prior=e.status;at=next;
  }
  add('cheque',row,'شيك',events);
  found.get(key('cheque',row.id)).statusEvents=row.events.map(e=>({status:e.status,date:e.date}));
 }
 return [...found.values()];
}
const fingerprint=s=>JSON.stringify([s.kind,s.id,s.date,s.amount,s.method,s.events[0]?.date,s.events[0]?.event]);
function project(db,state,asOf){
 const link=new Map(state.sourceLinks.map(l=>[l.sourceKey,l]));
 const rows=[];
 const add=(row)=>{if(row.date<=asOf)rows.push(row)};
 for(const source of treasurySources(db)){
  const l=link.get(source.sourceKey),accountId=l&&l.assignedOn<=asOf?l.accountId:null;
  for(const e of source.events)add({id:key(source.kind,source.id,e.event),sourceKey:source.sourceKey,sourceId:source.id,type:e.event,date:e.date,amount:e.amount,accountId,method:source.method});
 }
 for(const o of state.operations){
  if(o.kind==='transfer'){
   add({id:key('manual',o.id,'out'),sourceId:o.id,type:'transfer-out',date:o.date,amount:-o.amount,accountId:o.fromAccountId,reason:o.reason});
   add({id:key('manual',o.id,'in'),sourceId:o.id,type:'transfer-in',date:o.date,amount:o.amount,accountId:o.toAccountId,reason:o.reason});
  }else add({id:key('manual',o.id,'adjustment'),sourceId:o.id,type:'adjustment',date:o.date,amount:o.amount,accountId:o.accountId,reason:o.reason});
 }
 return rows.sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
}
function validate(db,state){
 if(!state||typeof state!=='object')fail('بيانات الخزينة غير صالحة');
 for(const k of ['accounts','sourceLinks','operations','reconciliations'])if(!Array.isArray(state[k]))fail('سجل الخزينة غير صالح');
 for(const k of ['accounts','operations','reconciliations']){
  const ids=state[k].map(r=>token(r.id,'الرقم'));
  if(new Set(ids).size!==ids.length)fail('رقم خزينة مكرر');
 }
 for(const a of state.accounts){
  token(a.name,'اسم الحساب');if(!['cash','bank'].includes(a.kind)||typeof a.active!=='boolean')fail('نوع الحساب غير صالح');date(a.openedOn);cents(a.opening);
 }
 const sourceMap=new Map(treasurySources(db).map(s=>[s.sourceKey,s])),seen=new Set();
 for(const l of state.sourceLinks){
  if(seen.has(l.sourceKey))fail('تم ربط المستند بالخزينة بالفعل');seen.add(l.sourceKey);
  const s=sourceMap.get(l.sourceKey);if(!s||!s.events.length||l.fingerprint!==fingerprint(s))fail('المستند المالي تغير أو لا يحتوي حركة فعلية');
  const first=s.events[0].date,assigned=date(l.assignedOn),a=validAccount(state,l.accountId,first);
  if(assigned<first||expectedType(s)&&expectedType(s)!==a.kind)fail('الحساب لا يطابق نوع أو تاريخ الحركة');
  reason(l.reason);
 }
 for(const o of state.operations){
  const day=date(o.date);reason(o.reason);
  if(o.kind==='transfer'){
   positive(o.amount);if(o.fromAccountId===o.toAccountId)fail('اختر حسابين مختلفين للتحويل');
   validAccount(state,o.fromAccountId,day);validAccount(state,o.toAccountId,day);
  }else if(o.kind==='adjustment'){signed(o.amount);validAccount(state,o.accountId,day)}else fail('نوع حركة خزينة غير معروف');
 }
 const rows=project(db,state,maxDay),rowById=new Map(rows.map(r=>[r.id,r]));
 if(rowById.size!==rows.length)fail('حركة خزينة مكررة');
 const usedRows=new Set(),statementKeys=new Set();
 for(const r of state.reconciliations){
  const row=rowById.get(r.movementId),checkedOn=date(r.checkedOn),statementDay=date(r.statementDate),a=validAccount(state,r.accountId,statementDay);
  if(a.kind!=='bank'||!row||row.accountId!==a.id||checkedOn<row.date||checkedOn<statementDay||signed(r.amount)!==row.amount)fail('بيانات المطابقة البنكية لا تطابق الحركة');
  const link=state.sourceLinks.find(l=>l.sourceKey===row.sourceKey);
  if(link&&checkedOn<link.assignedOn)fail('تاريخ المطابقة يسبق تخصيص الحساب');
  const statementKey=key('statement',a.id,token(r.statementId,'مرجع كشف البنك'));
  if(usedRows.has(r.movementId)||statementKeys.has(statementKey))fail('الحركة أو مرجع البنك تمت مطابقته بالفعل');
  usedRows.add(r.movementId);statementKeys.add(statementKey);reason(r.reason);
 }
 // Prevent a report from presenting an overflow as a valid balance.
 for(const id of [null,...state.accounts.map(a=>a.id)]){
  const list=rows.filter(r=>r.accountId===id);
  list.reduce((v,r)=>plus(v,r.amount),account(state,id)?.opening||0);
  list.filter(r=>r.amount>0).reduce((v,r)=>plus(v,r.amount),0);
  list.filter(r=>r.amount<0).reduce((v,r)=>plus(v,-r.amount),0);
 }
 return state;
}
export function assertTreasuryState(db){if(db.treasury!==undefined)validate(db,db.treasury);return db}
function change(db,fn){
 const state=structuredClone(db.treasury===undefined?blank():validate(db,db.treasury));
 const result=fn(state);validate(db,state);db.treasury=state;return structuredClone(result);
}
export function createTreasuryAccount(db,input){
 return change(db,s=>{
  const id=token(input.id,'رقم الحساب');duplicate(s.accounts,id);
  const row={id,name:token(input.name,'اسم الحساب'),kind:input.kind,openedOn:date(input.openedOn),opening:cents(input.opening??0),active:true};s.accounts.push(row);return row
 });
}
export function archiveTreasuryAccount(db,id){
 return change(db,s=>{const a=account(s,id);if(!a||!a.active)fail('الحساب غير متاح');a.active=false;return a});
}
export function mapTreasurySource(db,input){
 return change(db,s=>{
  const source=treasurySources(db).find(x=>x.sourceKey===input.sourceKey);
  if(!source||!source.events.length)fail('لا توجد حركة مالية فعلية للمستند');
  if(s.sourceLinks.some(l=>l.sourceKey===source.sourceKey))fail('تم تخصيص حساب المستند بالفعل');
  const day=date(input.assignedOn),a=validAccount(s,input.accountId,source.events[0].date,true);
  if(day<source.events[0].date||expectedType(source)&&expectedType(source)!==a.kind)fail('الحساب لا يطابق نوع أو تاريخ الحركة');
  const row={sourceKey:source.sourceKey,accountId:a.id,assignedOn:day,reason:reason(input.reason),fingerprint:fingerprint(source)};s.sourceLinks.push(row);return row
 });
}
export function postTreasuryOperation(db,input){
 return change(db,s=>{
  const id=token(input.id,'رقم الحركة');duplicate(s.operations,id);
  const day=date(input.date),row={id,kind:input.kind,date:day,reason:reason(input.reason)};
  if(input.kind==='transfer'){
   const from=validAccount(s,input.fromAccountId,day,true),to=validAccount(s,input.toAccountId,day,true);
   if(from.id===to.id)fail('اختر حسابين مختلفين للتحويل');
   Object.assign(row,{fromAccountId:from.id,toAccountId:to.id,amount:positive(input.amount)});
  }else if(input.kind==='adjustment')Object.assign(row,{accountId:validAccount(s,input.accountId,day,true).id,amount:signed(input.amount)});
  else fail('نوع حركة خزينة غير معروف');
  s.operations.push(row);return row
 });
}
export function reconcileTreasuryMovement(db,input){
 return change(db,s=>{
  const id=token(input.id,'رقم المطابقة');duplicate(s.reconciliations,id);
  const row={id,movementId:text(input.movementId,'معرف الحركة'),accountId:token(input.accountId,'رقم الحساب'),statementId:token(input.statementId,'مرجع كشف البنك'),statementDate:date(input.statementDate),checkedOn:date(input.checkedOn),amount:signed(input.amount),reason:reason(input.reason)};
  s.reconciliations.push(row);return row;
 });
}
export function treasuryReport(db,asOf=maxDay){
 asOf=date(asOf);const state=db.treasury===undefined?blank():validate(db,db.treasury);
 const rows=project(db,state,asOf),matched=new Set(state.reconciliations.filter(r=>r.checkedOn<=asOf).map(r=>r.movementId));
 const data=rows.map(r=>({...r,reconciled:matched.has(r.id)}));
 const summarize=rows=>({inflow:rows.filter(r=>r.amount>0).reduce((s,r)=>plus(s,r.amount),0),outflow:rows.filter(r=>r.amount<0).reduce((s,r)=>plus(s,-r.amount),0),net:rows.reduce((s,r)=>plus(s,r.amount),0),count:rows.length});
 const accounts=state.accounts.filter(a=>a.openedOn<=asOf).map(a=>{
  const list=data.filter(r=>r.accountId===a.id),totals=summarize(list),unmatched=a.kind==='bank'?list.filter(r=>!r.reconciled):[];
  return {...a,...totals,balance:plus(a.opening,totals.net),unmatchedCount:unmatched.length,unmatchedNet:unmatched.reduce((s,r)=>plus(s,r.amount),0)};
 });
 return {asOf,accounts,rows:data,unassigned:summarize(data.filter(r=>r.accountId===null)),pendingCheques:structuredClone(treasurySources(db).filter(s=>s.kind==='cheque'&&s.date<=asOf&&!(s.statusEvents.filter(e=>e.date<=asOf).at(-1)?.status)).map(s=>({id:s.id,amount:s.amount})))};
}
