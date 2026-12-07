import {businessDay} from './daily.mjs';

export function customerNames(orders){
 return [...new Set(orders.filter(o=>!o.customerId).map(o=>o.customer).filter(name=>typeof name==='string'&&name.trim()&&name!=='Walk-in'))].sort((a,b)=>a.localeCompare(b));
}
export function customerHistory(orders,customer,from,through,accountId=''){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(through)||from>through)throw Error('Choose a valid date range.');
 if(!accountId&&(!customer||customer==='Walk-in'))return {rows:[],totals:[]};
 const rows=[],totals=new Map();
 for(const o of orders){
  if((accountId?o.customerId!==accountId:!!o.customerId||o.customer!==customer)||!Number.isSafeInteger(o.total)||o.total<0)continue;
  for(const [kind,date] of [['Sale',o.date],['Refund',o.refundAt]]){
   if(!Number.isFinite(date)||date<=0)continue;
   const day=businessDay(date);if(day<from||day>through)continue;
   const currency=/^[A-Z]{3}$/.test(o.currency||'')?o.currency:null;
   const amount=kind==='Refund'?-o.total:o.total;
   rows.push({id:o.id,date,kind,currency,amount});
   if(currency)totals.set(currency,(totals.get(currency)||0)+amount);
  }
 }
 return {rows:rows.sort((a,b)=>b.date-a.date||b.id-a.id),totals:[...totals]};
}
