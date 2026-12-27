import {today,invoice} from './core.mjs';
import {chequeStatus} from './collections.mjs';
import {paymentMovements} from './payments.mjs';
export function movements(db,id,asOf='9999-12-31'){
 const rows=[];const add=(r,type,debit,credit,face=0,reference='')=>{if(r.date<=asOf&&(!id||id===r.customerId))rows.push({id:r.id,date:r.date,customerId:r.customerId,type,debit,credit,face,reference,notes:r.notes||''})};
 for(const c of db.customers){if(c.opening)add({id:'OPEN-'+c.id,date:c.start,customerId:c.id},'رصيد افتتاحي',Math.max(0,c.opening),Math.max(0,-c.opening))}
 for(const i of db.invoices){if(i.status==='posted')add(i,'فاتورة مبيعات',i.total,0,0,i.id)}
 for(const p of db.receipts)add(p,'تحصيل',0,p.amount,0,p.invoiceId);
 for(const r of db.returns)add(r,'مرتجع مبيعات',0,r.amount,0,r.invoiceId);
 for(const a of db.adjustments)add(a,'تسوية موثقة',a.debit,a.credit,0,a.reference||'');
 for(const c of db.cheques){
  add(c,'استلام ورقة قبض',0,0,c.amount,c.invoiceId);let prior='received';
  for(const e of c.events){const label={cleared:'تحصيل ورقة قبض',returned:'ارتداد ورقة قبض',cancelled:'إلغاء ورقة قبض'}[e.status];add({...c,date:e.date},label,e.status==='returned'&&prior==='cleared'?c.amount:0,e.status==='cleared'?c.amount:0,c.amount,c.invoiceId);prior=e.status}
 }
 rows.push(...paymentMovements(db,asOf).filter(r=>!id||r.customerId===id));
 return rows.sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
}
export function invoiceBalance(db,id,asOf='9999-12-31'){
 const i=invoice(db,id);if(!i||i.date>asOf)return null;
 const linkedRows=movements(db,i.customerId,asOf).filter(r=>r.reference===id&&r.type!=='فاتورة مبيعات');return i.total+linkedRows.reduce((n,r)=>n+r.debit-r.credit,0)
}
export function customerBalance(db,id,asOf='9999-12-31'){return movements(db,id,asOf).reduce((n,r)=>n+r.debit-r.credit,0)}
export const daysBetween=(from,to)=>Math.round((Date.parse(to)-Date.parse(from))/86400000);
export function aging(db,asOf=today()){return db.invoices.filter(i=>i.status==='posted'&&i.date<=asOf).map(i=>({...i,open:invoiceBalance(db,i.id,asOf),late:daysBetween(i.due,asOf)}))}
export function alerts(db,asOf=today(),window=db.settings.alertDays){return [
 ...aging(db,asOf).filter(i=>i.open>0).map(i=>({id:i.id,type:'فاتورة',customerId:i.customerId,due:i.due,amount:i.open,days:daysBetween(asOf,i.due),state:'open'})),
 ...db.cheques.filter(c=>c.date<=asOf&&['received','returned'].includes(chequeStatus(c,asOf))).map(c=>({id:c.id,type:'شيك',customerId:c.customerId,due:c.due,amount:c.amount,days:daysBetween(asOf,c.due),state:chequeStatus(c,asOf)}))
 ].filter(x=>x.days<=window||x.state==='returned').sort((a,b)=>a.due.localeCompare(b.due))}
export function summary(db,from='0001-01-01',to=today()){
 const rows=movements(db,null,to).filter(r=>r.date>=from);const sum=(type,key)=>rows.filter(r=>r.type===type).reduce((n,r)=>n+r[key],0);
 const balances=db.customers.map(c=>({...c,balance:customerBalance(db,c.id,to)}));const ar=aging(db,to);return {sales:sum('فاتورة مبيعات','debit'),returns:sum('مرتجع مبيعات','credit'),collections:sum('تحصيل','credit')+sum('تحصيل ورقة قبض','credit')-sum('ارتداد ورقة قبض','debit')-sum('عكس تحصيل','debit'),debt:balances.reduce((n,c)=>n+Math.max(0,c.balance),0),credit:balances.reduce((n,c)=>n+Math.max(0,-c.balance),0),open:ar.filter(i=>i.open>0).length,overdue:ar.filter(i=>i.open>0&&i.late>0).reduce((n,i)=>n+i.open,0),pending:db.cheques.filter(c=>c.date<=to&&chequeStatus(c,to)==='received').reduce((n,c)=>n+c.amount,0),balances}
}
