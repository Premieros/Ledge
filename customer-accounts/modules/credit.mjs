// Central customer credit and aging reconciliation. All amounts are integer
// minor currency units. These operations share the existing ledger projection;
// no independent balance, synthetic opening payment, or database is created.
import {text,cents,date,customer,invoice,today,fail} from './core.mjs';
import {saveInvoice,voidInvoice} from './sales.mjs';
import {movements,invoiceBalance,customerBalance,daysBetween} from './ledger.mjs';

const END='9999-12-31';
const KIND='documented-adjustment-v1';
const paymentTypes=new Set(['تحصيل','تخصيص دفعة مقدمة','عكس تحصيل']);
const integer=n=>{if(!Number.isSafeInteger(n))fail('إجمالي الرصيد يتجاوز النطاق المالي الآمن');return n};
const add=(a,b)=>integer(integer(a)+integer(b));
const signed=r=>add(cents(r.debit),-cents(r.credit));
const sum=(rows,value)=>rows.reduce((n,row)=>add(n,value(row)),0);
const short=(value,label,max=250)=>{const s=text(value,label);if(s.length>max)fail(label+' أطول من المسموح');return s};
const openingId=id=>'OPEN-'+id;

function requireCustomer(db,id,{active=false}={}){
 const c=customer(db,text(id,'كود العميل'));
 if(!c||(active&&!c.active))fail('العميل غير متاح');
 return c;
}

function ownInvoice(db,id,customerId,at){
 const i=invoice(db,id);
 if(!i||i.status!=='posted'||i.customerId!==customerId||i.date>at)fail('الفاتورة لا تطابق العميل أو تاريخ الحركة');
 return i;
}

// Canonical aging rows, signed invoice credits, opening balances and
// unallocated advances are all included. No automatic invoice allocation.
export function customerAgingReconciliation(db,customerId,asOf=today()){
 const c=requireCustomer(db,customerId);date(asOf);
 const byId=new Map(db.invoices.map(i=>[i.id,i]));
 if(byId.size!==db.invoices.length)fail('رقم فاتورة مكرر');
 const invoices=db.invoices.filter(i=>i.customerId===c.id&&i.status==='posted'&&i.date<=asOf).map(i=>{
  const balance=integer(invoiceBalance(db,i.id,asOf)),late=daysBetween(date(i.due),asOf);
  const bucket=late<=0?'current':late<=30?'1-30':late<=60?'31-60':late<=90?'61-90':'90+';
  return {id:i.id,customerId:i.customerId,date:i.date,due:i.due,total:i.total,balance,late,bucket};
 });
 const agingBuckets={current:0,'1-30':0,'31-60':0,'61-90':0,'90+':0};
 for(const row of invoices)if(row.balance>0)agingBuckets[row.bucket]=add(agingBuckets[row.bucket],row.balance);
 const openInvoices=sum(invoices,i=>Math.max(0,i.balance));
 const invoiceCredits=sum(invoices,i=>Math.max(0,-i.balance));
 const signedInvoices=add(openInvoices,-invoiceCredits);
 let opening=0,unallocatedAdjustments=0,unallocatedPayments=0,unclassified=0;
 const unmatched=[];
 for(const r of movements(db,c.id,asOf)){
  const amount=signed(r);
  if(r.type==='رصيد افتتاحي'){opening=add(opening,amount);continue}
  const linked=byId.get(r.reference);
  if(linked&&linked.customerId===c.id&&linked.status==='posted'&&linked.date<=asOf&&r.date>=linked.date)continue;
  // Unknown/nonmatching invoice references must not disappear from aging.
  if(r.reference){unclassified=add(unclassified,amount);unmatched.push({id:r.id,date:r.date,type:r.type,reference:r.reference,amount});continue}
  if(r.type==='تسوية موثقة')unallocatedAdjustments=add(unallocatedAdjustments,amount);
  else if(paymentTypes.has(r.type))unallocatedPayments=add(unallocatedPayments,amount);
  else {unclassified=add(unclassified,amount);unmatched.push({id:r.id,date:r.date,type:r.type,reference:'',amount})}
 }
 const total=integer(customerBalance(db,c.id,asOf));
 const explained=[signedInvoices,opening,unallocatedAdjustments,unallocatedPayments,unclassified].reduce(add,0);
 return {customerId:c.id,asOf,invoices,agingBuckets,openInvoices,invoiceCredits,signedInvoices,opening,unallocatedAdjustments,unallocatedPayments,unclassified,unmatched,total,explained,difference:add(total,-explained),reconciled:total===explained&&!unmatched.length};
}

// Legacy zero was simply an unset credit limit. Preserve that meaning and
// never invalidate imported history. Negative limits are invalid policy data.
export function customerCreditStatus(db,customerId,asOf=today()){
 const c=requireCustomer(db,customerId);date(asOf);const limit=cents(c.limit||0);
 if(limit<0)fail('حد الائتمان لا يمكن أن يكون سالباً');
 const balance=integer(customerBalance(db,c.id,asOf)),exposure=Math.max(0,balance);
 return {customerId:c.id,asOf,limit,configured:limit>0,balance,exposure,overLimit:limit>0&&exposure>limit,headroom:limit>0?add(limit,-balance):null};
}

// Validate the actual canonical invoice result on a clone first. Check the
// resulting exposure at every affected movement day, protecting a backdated
// invoice too. Existing over-limit history is not rejected unless worsened.
export function saveInvoiceWithCreditLimit(db,input,{edit=false}={}){
 const normalizedId=text(input.id,'رقم الفاتورة');
 const before=db.invoices.find(i=>i.id===normalizedId);
 if(edit&&before&&db.adjustments.some(a=>a.reference===before.id))fail('الفاتورة مرتبطة بتسوية موثقة؛ لا يمكن تعديلها');
 const copy=structuredClone(db);
 const result=saveInvoice(copy,input,{edit});
 const c=requireCustomer(db,result.customerId,{active:true});
 const limit=cents(c.limit||0);
 if(limit<0)fail('حد الائتمان لا يمكن أن يكون سالباً');
 if(limit>0){
  const first=before?.customerId===c.id&&before.date<result.date?before.date:result.date;
  const prior=movements(db,c.id,END),next=movements(copy,c.id,END);
  const dates=[...new Set([first,result.date,...prior.map(r=>r.date),...next.map(r=>r.date),END])].filter(d=>d>=first).sort();
  // Sweep once by date, avoiding recalculating the full account for each date.
  let oldBalance=0,newBalance=0,p=0,n=0;
  for(const day of dates){
   while(p<prior.length&&prior[p].date<=day)oldBalance=add(oldBalance,signed(prior[p++]));
   while(n<next.length&&next[n].date<=day)newBalance=add(newBalance,signed(next[n++]));
   if(newBalance>limit&&newBalance>oldBalance)fail('حد الائتمان للعميل غير كافٍ بتاريخ '+day);
  }
 }
 return saveInvoice(db,input,{edit});
}

export function voidInvoiceWithAdjustmentGuard(db,id){
 if(db.adjustments.some(a=>a.reference===id))fail('الفاتورة مرتبطة بتسوية موثقة؛ لا يمكن إلغاؤها');
 return voidInvoice(db,id);
}

function sourceIds(db){
 return new Set([...db.customers.map(c=>openingId(c.id)),...db.invoices.map(i=>i.id),...db.receipts.map(r=>r.id),...db.cheques.map(r=>r.id),...db.returns.map(r=>r.id),...db.adjustments.map(a=>a.id),
 ...(db.customerPayments||[]).flatMap(p=>[p.id,...(p.applications||[]).map(a=>a.id),...(p.reversed?[p.reversed.id]:[])])]);
}
function unusedId(db,id){if(sourceIds(db).has(id))fail('رقم الحركة مستخدم بالفعل');return id}
const minimumDay=(day,notBefore)=>{if(notBefore&&day<date(notBefore))fail('التاريخ يقع ضمن فترة مغلقة أو قبل التاريخ المسموح')};

// A debit/credit correction is explicit, linked to evidence and optionally
// an invoice. Credit is not a cash receipt: it remains a separate ledger type.
// The optional boundary is supplied by the period-close contract at integration.
export function postCustomerAdjustment(db,input,{notBefore}={}){
 const id=unusedId(db,short(input.id,'رقم التسوية',100));
 const c=requireCustomer(db,input.customerId,{active:true});
 const day=date(input.date);minimumDay(day,notBefore);
 if(day<c.start)fail('تاريخ التسوية يسبق بدء حساب العميل');
 const debit=cents(input.debit??0),credit=cents(input.credit??0);
 if(debit<0||credit<0||((debit===0)===(credit===0)))fail('حدد قيمة مدينة أو دائنة واحدة فقط');
 const reason=short(input.reason,'سبب التسوية');
 const evidenceRef=short(input.evidenceRef,'مرجع مستند التسوية');
 const reference=input.invoiceId?short(input.invoiceId,'رقم الفاتورة',100):'';
 if(db.adjustments.some(a=>a.kind===KIND&&!a.reverses&&a.customerId===c.id&&a.evidenceRef===evidenceRef))fail('مستند التسوية مسجل من قبل');
 if(reference){
  ownInvoice(db,reference,c.id,day);
  if(credit>0&&credit>Math.min(invoiceBalance(db,reference,day),invoiceBalance(db,reference,END)))fail('التسوية الدائنة تتجاوز مستحق الفاتورة؛ استخدم تسوية حساب منفصلة عند وجود رصيد دائن');
 }
 const result={kind:KIND,id,customerId:c.id,customerName:c.name,date:day,debit,credit,reference,evidenceRef,notes:reason,reverses:null};
 db.adjustments.push(result);return result;
}

export function reverseCustomerAdjustment(db,adjustmentId,input,{notBefore}={}){
 const original=db.adjustments.find(a=>a.id===adjustmentId&&a.kind===KIND&&!a.reverses);
 if(!original||db.adjustments.some(a=>a.reverses===adjustmentId))fail('التسوية غير متاحة للعكس');
 const id=unusedId(db,short(input.id,'رقم العكس',100)),day=date(input.date);minimumDay(day,notBefore);
 if(day<original.date)fail('تاريخ العكس يسبق التسوية الأصلية');
 const c=requireCustomer(db,original.customerId);
 if(original.reference)ownInvoice(db,original.reference,c.id,day);
 const result={kind:KIND,id,customerId:c.id,customerName:original.customerName,date:day,debit:original.credit,credit:original.debit,reference:original.reference,evidenceRef:original.evidenceRef,notes:short(input.reason,'سبب العكس'),reverses:original.id};
 db.adjustments.push(result);return result;
}

// Validate new documented records but don't retroactively reject legacy
// adjustment rows which were imported before this contract existed.
export function assertDocumentedAdjustments(db){
 const all=db.adjustments,seen=new Set(),sources=new Set(),reversed=new Set();
 const otherIds=sourceIds({...db,adjustments:[]});
 for(const a of all){
  if(seen.has(a.id))fail('رقم تسوية مكرر');seen.add(a.id);
  if(a.kind!==KIND)continue;
  const c=requireCustomer(db,a.customerId),day=date(a.date);
  if(day<c.start||otherIds.has(a.id)||short(a.id,'رقم التسوية',100)!==a.id)fail('رقم أو تاريخ تسوية غير صالح');
  if(short(a.evidenceRef,'مرجع مستند التسوية')!==a.evidenceRef||short(a.notes,'سبب التسوية')!==a.notes||(a.reference&&short(a.reference,'رقم الفاتورة',100)!==a.reference))fail('مرجع أو بيان تسوية غير صالح');
  short(a.customerName,'اسم العميل المسجل');
  const d=cents(a.debit),cr=cents(a.credit);
  if(d<0||cr<0||((d===0)===(cr===0)))fail('مبلغ تسوية غير صالح');
  if(a.reference)ownInvoice(db,a.reference,c.id,day);
  if(a.reverses===null){
   const key=JSON.stringify([a.customerId,a.evidenceRef]);
   if(sources.has(key))fail('مستند تسوية مكرر');sources.add(key);
  }else{
   const original=all.find(x=>x.id===a.reverses&&x.kind===KIND&&x.reverses===null);
   if(!original||reversed.has(a.reverses)||original.date>day||original.customerId!==a.customerId||original.reference!==a.reference||original.customerName!==a.customerName||original.evidenceRef!==a.evidenceRef||original.debit!==cr||original.credit!==d)fail('عكس تسوية غير مطابق للأصل');
   reversed.add(a.reverses);
  }
 }
 return db;
}
