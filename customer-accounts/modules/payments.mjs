import {text,cents,date,customer,invoice,unique,fail} from './core.mjs';

// New multi-invoice receipts coexist with immutable legacy single-invoice
// receipts. Store a single document and exact allocation slices, never
// duplicate a receipt in the legacy array. The optional collection is
// additive; a schema-1 workbook without it still reads unchanged.
const rows=db=>db.customerPayments||[];
const refs=new Set(['نقدي','تحويل','بطاقة']);
const idOf=(v)=>text(v,'رقم القبض');
const dateAt=(value)=>date(value);
const find=(db,id)=>rows(db).find(p=>p.id===id);
const allPaymentIds=db=>new Set([...db.receipts.map(r=>r.id),...rows(db).flatMap(p=>[p.id,...(p.applications||[]).map(a=>a.id),...(p.reversed?[p.reversed.id]:[])])]);

export function customerPaymentStatus(payment,asOf='9999-12-31') {
 return payment.reversed && payment.reversed.date<=asOf ? 'reversed' : 'posted';
}

function checkedAllocations(db,customerId,day,amount,allocations,openAmount) {
 if(!Array.isArray(allocations))fail('حدد الفواتير المخصصة');
 const seen=new Set();let allocated=0;
 const result=allocations.map(x=>{
   const invoiceId=idOf(x.invoiceId);
   if(seen.has(invoiceId))fail('الفاتورة مكررة في التخصيص');
   seen.add(invoiceId);
   const source=invoice(db,invoiceId), value=cents(x.amount);
   if(!source||source.customerId!==customerId||source.date>day)fail('الفاتورة لا تطابق العميل أو تاريخ السداد');
   const historical=openAmount(db,invoiceId,day),current=openAmount(db,invoiceId,'9999-12-31');
   if(historical===null||current===null)fail('تعذر التحقق من مستحق الفاتورة');
   const open=Math.min(cents(historical),cents(current));
   if(value<=0||value>open)fail('التخصيص يتجاوز مستحق الفاتورة '+invoiceId);
   allocated=cents(allocated+value);
   if(allocated>amount)fail('مجموع التخصيص أكبر من قيمة الدفعة');
   return {invoiceId,amount:value};
 });
 return {allocations:result,unapplied:amount-allocated};
}

export function postCustomerPayment(db,input,openAmount) {
 const id=idOf(input.id);
 if(allPaymentIds(db).has(id))fail('رقم القبض مستخدم بالفعل');
 const c=customer(db,input.customerId);
 if(!c||!c.active)fail('اختر عميل نشط');
 const day=dateAt(input.date),amount=cents(input.amount);
 if(amount<=0)fail('قيمة القبض يجب أن تكون أكبر من صفر');
 if(!refs.has(input.method))fail('طريقة السداد غير صالحة');
 if(typeof openAmount!=='function')fail('لا يمكن التحقق من المبالغ المتبقية');
 const x=checkedAllocations(db,c.id,day,amount,input.allocations,openAmount);
 if(x.unapplied>0&&input.confirmAdvance!==true)fail('أكد تسجيل الرصيد غير المخصص كدفعة مقدمة للعميل');
 const row={id,customerId:c.id,customerName:c.name,date:day,amount,method:input.method,notes:String(input.notes||''),...x,applications:[],reversed:null};
 (db.customerPayments??=[]).push(row);
 return row;
}

// Compute the allocation state as-of, including later transfers of an
// unabated advance. Never mutate the original receipt or its allocations.
export function paymentAllocationAt(p,asOf) {
 const byInvoice=new Map(p.allocations.map(a=>[a.invoiceId,a.amount]));
 let unapplied=p.unapplied;
 for(const event of p.applications||[]){
   if(event.date>asOf)continue;
   for(const a of event.allocations){byInvoice.set(a.invoiceId,(byInvoice.get(a.invoiceId)||0)+a.amount);unapplied-=a.amount;}
 }
 return {allocations:[...byInvoice].map(([invoiceId,amount])=>({invoiceId,amount})),unapplied};
}

export function allocateCustomerAdvance(db,paymentId,input,openAmount) {
 const p=find(db,paymentId);
 if(!p||p.reversed)fail('القبض غير متاح للتخصيص');
 const day=dateAt(input.date),id=idOf(input.id);
 if(day<(p.applications.at(-1)?.date||p.date))fail('تاريخ التخصيص يسبق حركة سابقة');
 if(allPaymentIds(db).has(id))fail('رقم التخصيص مستخدم بالفعل');
 const position=paymentAllocationAt(p,day);
 if(typeof openAmount!=='function')fail('لا يمكن التحقق من المبالغ المتبقية');
 const x=checkedAllocations(db,p.customerId,day,position.unapplied,input.allocations,openAmount);
 if(!x.allocations.length)fail('حدد مبلغ تخصيص صالح');
 const event={id,date:day,allocations:x.allocations,notes:String(input.notes||'')};
 p.applications.push(event);return event;
}

export function reverseCustomerPayment(db,paymentId,input) {
 const p=find(db,paymentId);if(!p||p.reversed)fail('القبض غير متاح للعكس');
 const day=dateAt(input.date),id=idOf(input.id),reason=text(input.reason,'سبب العكس');
 if(reason.length<3||reason.length>250||day<(p.applications.at(-1)?.date||p.date))fail('راجع تاريخ وسبب العكس');
 if(allPaymentIds(db).has(id))fail('رقم العكس مستخدم بالفعل');
 const final=paymentAllocationAt(p,day);
 p.reversed={id,date:day,reason,...final};
 return p.reversed;
}

// Single customer cash movement split by allocation reference. Later
// allocations are net-zero transfers, not new collections. Reversal exactly
// reverses the positions at the confirmed reversal date.
export function paymentMovements(db,asOf='9999-12-31') {
 const out=[];
 const add=(p,day,id,type,debit,credit,reference='',notes='')=>{
   if(day<=asOf)out.push({id,date:day,customerId:p.customerId,type,debit,credit,face:0,reference,notes});
 };
 for(const p of rows(db)){
   for(const a of p.allocations)add(p,p.date,p.id,'تحصيل',0,a.amount,a.invoiceId,p.notes);
   if(p.unapplied>0)add(p,p.date,p.id,'تحصيل',0,p.unapplied,'',p.notes);
   for(const event of p.applications){
     const sum=event.allocations.reduce((n,a)=>n+a.amount,0);
     add(p,event.date,event.id,'تخصيص دفعة مقدمة',sum,0,'',event.notes);
     for(const a of event.allocations)add(p,event.date,event.id,'تخصيص دفعة مقدمة',0,a.amount,a.invoiceId,event.notes);
   }
   if(p.reversed){
     for(const a of p.reversed.allocations)add(p,p.reversed.date,p.reversed.id,'عكس تحصيل',a.amount,0,a.invoiceId,p.reversed.reason);
     if(p.reversed.unapplied>0)add(p,p.reversed.date,p.reversed.id,'عكس تحصيل',p.reversed.unapplied,0,'',p.reversed.reason);
   }
 }
 return out;
}

// Strict additive snapshot validation used on import and before every commit.
export function assertCustomerPayments(db) {
 if(db.customerPayments===undefined)return;
 if(!Array.isArray(db.customerPayments))fail('سجل دفعات العملاء غير صالح');
 const seen=new Set(db.receipts.map(r=>r.id));const eventIds=new Set();
 for(const p of db.customerPayments){
   if(!p||seen.has(idOf(p.id))||!customer(db,p.customerId)||!refs.has(p.method))fail('دفعة عميل مكررة أو غير صالحة');
   seen.add(p.id);
   const day=dateAt(p.date),amount=cents(p.amount),unapplied=cents(p.unapplied);
   if(amount<=0||unapplied<0||!Array.isArray(p.allocations)||!Array.isArray(p.applications))fail('دفعة عميل غير صالحة');
   const check=(values,at)=>{
     if(!Array.isArray(values))fail('تخصيصات غير صالحة');
     let n=0;const ids=new Set();
     for(const a of values){
       const i=invoice(db,a.invoiceId),value=cents(a.amount);
       if(!i||i.customerId!==p.customerId||i.date>at||value<=0||ids.has(a.invoiceId))fail('تخصيص لا يطابق الفاتورة');
       ids.add(a.invoiceId);n=cents(n+value);
     }
     return n;
   };
   if(check(p.allocations,day)+unapplied!==amount)fail('إجمالي تخصيص القبض غير مطابق');
   let prior=day,remaining=unapplied;
   for(const event of p.applications){
     const at=dateAt(event.date);if(at<prior||eventIds.has(idOf(event.id))||!event.allocations.length)fail('حركة تخصيص غير صالحة');
     eventIds.add(event.id);prior=at;remaining-=check(event.allocations,at);if(remaining<0)fail('تخصيص أكبر من الرصيد المقدم');
   }
   if(p.reversed!==null){
     if(!p.reversed||dateAt(p.reversed.date)<prior||eventIds.has(idOf(p.reversed.id))||!text(p.reversed.reason,'سبب العكس'))fail('عكس تحصيل غير صالح');
     eventIds.add(p.reversed.id);
     const snapshot=paymentAllocationAt(p,p.reversed.date);
     if(JSON.stringify(snapshot.allocations)!==JSON.stringify(p.reversed.allocations)||snapshot.unapplied!==p.reversed.unapplied)fail('عكس التحصيل لا يطابق التخصيص الأصلي');
   }
 }
 for(const id of eventIds){if(seen.has(id))fail('رقم حركة التحصيل مكرر')}
}
