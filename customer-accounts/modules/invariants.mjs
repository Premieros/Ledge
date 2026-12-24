import {assertCustomerSalesState} from './customer-sales.mjs';
import {fail,text,cents,date,customer,invoice} from './core.mjs';
import {returnedQty} from './sales.mjs';
import {assertDocumentedAdjustments} from './credit.mjs';
import {assertAdministrationState} from './administration.mjs';
import {assertTreasuryState} from './treasury.mjs';
import {assertPaymentPlans} from './payment-plans.mjs';
import {assertCustomerPayments} from './payments.mjs';
export function assertState(db){
 if(db?.schema!==1)fail('صيغة النسخة غير مدعومة');
 for(const k of ['products','customers','invoices','receipts','cheques','returns','adjustments','versions'])if(!Array.isArray(db[k]))fail('ملف غير صالح');
 for(const k of ['products','customers','invoices','receipts','cheques','returns','adjustments'])if(new Set(db[k].map(x=>x.id)).size!==db[k].length)fail('معرّفات مكررة في '+k);
 for(const p of db.products){text(p.id,'باركود');text(p.name,'اسم الصنف');cents(p.price);}
 for(const c of db.customers){text(c.id,'كود العميل');text(c.name,'اسم العميل');date(c.start);cents(c.opening);cents(c.limit)}
 for(const i of db.invoices){if(!customer(db,i.customerId)||!['posted','void'].includes(i.status)||!i.lines?.length)fail('فاتورة غير صالحة');date(i.date);date(i.due);if(i.due<i.date)fail('استحقاق غير صالح');cents(i.total);if(i.lines.reduce((n,l)=>n+cents(l.total),0)!==i.total)fail('إجمالي الفاتورة غير مطابق');}
 for(const k of ['receipts','cheques','returns'])for(const r of db[k]){const i=invoice(db,r.invoiceId);if(!i||i.customerId!==r.customerId)fail('حركة لا تطابق فاتورتها');date(r.date);if(r.date<i.date||cents(r.amount)<=0)fail('حركة غير صالحة');if(k==='cheques'){date(r.due);let prior='received',prevDate=r.date;for(const e of r.events){if(date(e.date)<prevDate||!({received:['cleared','returned','cancelled'],cleared:['returned']}[prior]||[]).includes(e.status))fail('تاريخ حالة شيك غير صالح');prevDate=e.date;prior=e.status}}}
 for(const i of db.invoices)for(const l of i.lines)if(returnedQty(db,i.id,l.id)>l.qty+1e-8)fail('مرتجع زائد');
 assertCustomerSalesState(db);assertCustomerPayments(db);assertTreasuryState(db);assertPaymentPlans(db);assertDocumentedAdjustments(db);assertAdministrationState(db);
 return db;
}

