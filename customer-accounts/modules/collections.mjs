import {text,invoice,unique,cents,date,fail} from './core.mjs';
export function addReceipt(db,input){
 let inv=invoice(db,input.invoiceId);if(!inv)fail('اختر فاتورة صالحة');let id=text(input.id,'رقم الإيصال');unique(db.receipts,id);
 const amount=cents(input.amount);if(amount<=0)fail('المبلغ يجب أن يكون أكبر من صفر');const day=date(input.date);if(day<inv.date)fail('تاريخ القبض يسبق الفاتورة');
 const row={id,invoiceId:inv.id,customerId:inv.customerId,date:day,amount,method:text(input.method,'طريقة السداد'),notes:String(input.notes||'')};db.receipts.push(row);return row;
}
export function addCheque(db,input){
 const inv=invoice(db,input.invoiceId);if(!inv)fail('اختر فاتورة صالحة');const id=text(input.id,'رقم الإيصال');unique(db.cheques,id);const number=text(input.number,'رقم الشيك'),bank=text(input.bank,'البنك');
 if(db.cheques.some(x=>x.number===number&&x.bank===bank))fail('رقم الشيك موجود لنفس البنك');
 let amount=cents(input.amount);if(amount<=0)fail('المبلغ يجب أن يكون أكبر من صفر');const issued=date(input.date),due=date(input.due);if(issued<inv.date||due<issued)fail('راجع تاريخ الاستلام والاستحقاق');
 const row={id,invoiceId:inv.id,customerId:inv.customerId,number,bank,amount,date:issued,due,notes:String(input.notes||''),events:[]};db.cheques.push(row);return row;
}
export const chequeStatus=(x,asOf='9999-12-31')=>x.events.filter(e=>e.date<=asOf).at(-1)?.status||'received';
export function chequeAction(db,id,status,at){
 const c=db.cheques.find(x=>x.id===id);if(!c)fail('الشيك غير موجود');at=date(at);const prev=chequeStatus(c);
 if(at<(c.events.at(-1)?.date||c.date)||!({received:['cleared','returned','cancelled'],cleared:['returned']}[prev]||[]).includes(status))fail('هذه الحركة غير متاحة لإجراء الشيك الحالي');
 c.events.push({status,date:at});return c;
}
