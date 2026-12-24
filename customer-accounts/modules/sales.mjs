import {representativeSnapshot} from './customer-sales.mjs';
import {text,customer,invoice,date,num,cents,unique,fail} from './core.mjs';
export const invoiceTotals=(lines,taxRate=0)=>{
 taxRate=Number(taxRate);if(!Number.isFinite(taxRate)||taxRate<0||taxRate>100)fail('نسبة الضريبة غير صحيحة');
 let subtotal=0,discount=0,net=0;const result=lines.map(l=>{
  const qty=num(l.qty),price=cents(l.price);if(price<0)fail('السعر غير صحيح');const gross=Math.round(qty*price);const d=Number(l.discountRate||0);if(!Number.isFinite(d)||d<0||d>100)fail('نسبة الخصم غير صحيحة');
  const reduction=Math.round(gross*d/100),lineNet=gross-reduction;subtotal+=gross;discount+=reduction;net+=lineNet;return {...l,qty,price,discountRate:d,gross,discount:reduction,net:lineNet};
 });const tax=Math.round(net*taxRate/100);let allocated=0;
 result.forEach((l,i)=>{const target=net?Math.round(tax*result.slice(0,i+1).reduce((a,b)=>a+b.net,0)/net):0;l.tax=target-allocated;allocated=target;l.total=l.net+l.tax;});
 return {lines:result,subtotal,discount,net,taxRate,tax,total:cents(net+tax)};
};
export const linked=(db,id)=>db.adjustments.some(a=>a.reference===id)||[...db.receipts,...db.cheques,...db.returns].some(x=>x.invoiceId===id)||
 (db.customerPayments||[]).some(p=>p.allocations.some(a=>a.invoiceId===id)||p.applications.some(e=>e.allocations.some(a=>a.invoiceId===id)));
export function saveInvoice(db,input,{edit=false}={}){
 let id=text(input.id,'رقم الفاتورة');let old=db.invoices.find(x=>x.id===id);
 if((edit&&!old)||(!edit&&old)||old?.status==='void')fail('رقم الفاتورة غير متاح');
 if(edit&&linked(db,id))fail('الفاتورة مرتبطة بتحصيل أو شيك أو مرتجع، لا يمكن تعديلها');
 let c=customer(db,input.customerId);if(!c||!c.active)fail('اختر عميل نشط');
 const issued=date(input.date),due=date(input.due);if(due<issued)fail('الاستحقاق لا يسبق تاريخ الفاتورة');
 if(!input.lines?.length)fail('أضف بنداً واحداً على الأقل');
 const rows=input.lines.map((l,i)=>{let p=db.products.find(x=>x.id===l.productId);if(!p||!p.active)fail('الصنف غير متاح');return {...l,id:String(i+1),name:p.name,productId:p.id}});
 const t=invoiceTotals(rows,input.taxRate);if(t.total<=0)fail('إجمالي الفاتورة يجب أن يكون أكبر من صفر');
 const row={id,customerId:c.id,customerName:c.name,date:issued,due,notes:String(input.notes||''),status:'posted',...representativeSnapshot(c,input,old),...t};
 if(old){db.versions.push({action:'تعديل',at:new Date().toISOString(),document:structuredClone(old)});for(const k of ['customerType','representativeId','representativeName'])delete old[k];Object.assign(old,row);}else db.invoices.push(row);
 return row;
}
export function voidInvoice(db,id){
 const row=invoice(db,id);if(!row)fail('الفاتورة غير موجودة');if(linked(db,id))fail('لا يمكن إلغاء فاتورة مرتبطة بحركة');
 db.versions.push({action:'إلغاء',at:new Date().toISOString(),document:structuredClone(row)});row.status='void';return row;
}
export function returnedQty(db,id,lineId){return db.returns.filter(r=>r.invoiceId===id).flatMap(r=>r.lines).filter(l=>l.lineId===lineId).reduce((n,l)=>n+l.qty,0)}
export function addReturn(db,input){
 const inv=invoice(db,input.invoiceId);if(!inv)fail('الفاتورة الأصلية غير موجودة');const id=text(input.id,'رقم المرتجع');unique(db.returns,id);let at=date(input.date);if(at<inv.date)fail('تاريخ المرتجع يسبق الفاتورة');if(!input.lines?.length)fail('أدخل كمية مرتجعة');
 let seen=new Set();const lines=input.lines.map(r=>{let l=inv.lines.find(x=>x.id===r.lineId);if(!l||seen.has(r.lineId))fail('بند مكرر أو غير موجود');seen.add(r.lineId);let qty=num(r.qty),prior=returnedQty(db,inv.id,l.id);if(qty+prior>l.qty+1e-8)fail('الكمية تتجاوز المتاح للمرتجع');
 const after=Math.round(l.total*(qty+prior)/l.qty),before=Math.round(l.total*prior/l.qty);return {lineId:l.id,name:l.name,productId:l.productId,qty,amount:after-before};});
 const row={id,invoiceId:inv.id,customerId:inv.customerId,date:at,notes:String(input.notes||''),lines,amount:cents(lines.reduce((n,l)=>n+l.amount,0))};db.returns.push(row);return row;
}
