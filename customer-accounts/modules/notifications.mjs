import {alerts,daysBetween} from './ledger.mjs';
import {paymentPlansReport} from './payment-plans.mjs';

export function workspaceAlerts(db,asOf,window){
 const existing=alerts(db,asOf,window),promises=paymentPlansReport(db,{asOf}).plans.flatMap(p=>p.installments.filter(i=>i.remaining>0&&daysBetween(asOf,i.due)<=window).map(i=>({id:i.id,targetId:p.invoiceId,type:'وعد تحصيل',customerId:p.customerId,due:i.due,amount:i.remaining,days:daysBetween(asOf,i.due),state:i.status})));
 // Preserve actual invoice due alerts and explicit promise reminders as
 // separate types; promised amounts never alter the financial balance.
 return [...existing,...promises].sort((a,b)=>a.due.localeCompare(b.due)||a.id.localeCompare(b.id));
}
