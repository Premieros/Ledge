// Customer hierarchy is local master data; invoices retain immutable attribution snapshots.
import {fail,date,today} from './core.mjs';
export const customerTypeNames={direct:'وكيل مباشر',branch:'فرع',unknown:'غير محدد'};
const clean=s=>String(s??'').trim();
export function normalizeCustomerProfile(input,old={}){
 const customerType=input.customerType===undefined?(old.customerType||'unknown'):input.customerType;
 if(!Object.hasOwn(customerTypeNames,customerType))fail('نوع العميل غير صحيح');
 const list=input.representatives===undefined?(old.representatives||[]):input.representatives;
 if(!Array.isArray(list)||list.length>500)fail('قائمة المناديب غير صالحة');
 const representatives=list.map(r=>({id:clean(r.id),name:clean(r.name)}));
 if(representatives.some(r=>!r.id||!r.name||r.id.length>80||r.name.length>160||/[\r\n\t]/.test(r.id+r.name))||new Set(representatives.map(r=>r.id)).size!==representatives.length)fail('أكواد وأسماء المناديب مطلوبة وغير مكررة');
 if(customerType!=='branch'&&representatives.length)fail('المناديب خاصون بعميل من نوع فرع');
 return {customerType,representatives};
}
export function representativeSnapshot(c,input,old){
 // Editing an existing invoice with the same customer must not rewrite historical attribution.
 if(old?.customerId===c.id)return Object.fromEntries(['customerType','representativeId','representativeName'].filter(k=>old[k]!==undefined).map(k=>[k,old[k]]));
 const type=c.customerType||'unknown',rep=clean(input.representativeId);
 if(type==='branch'){
  const r=(c.representatives||[]).find(x=>x.id===rep);
  if(!r)fail('اختر مندوبًا تابعًا لهذا الفرع');
  return {customerType:type,representativeId:r.id,representativeName:r.name};
 }
 if(rep)fail('لا يمكن اختيار مندوب لعميل ليس فرعًا');
 return type==='unknown'?{}:{customerType:type};
}
export function assertCustomerSalesState(db){
 for(const c of db.customers){
  if(c.customerType!==undefined||c.representatives!==undefined){
   const p=normalizeCustomerProfile(c);
   if(p.customerType!==c.customerType||JSON.stringify(p.representatives)!==JSON.stringify(c.representatives))fail('بيانات توزيع العميل غير صالحة');
  }
 }
 for(const i of db.invoices){
  if(i.customerType===undefined)continue;
  if(!['direct','branch','unknown'].includes(i.customerType))fail('نوع عميل الفاتورة غير صحيح');
  if(i.customerType==='branch'&&(!clean(i.representativeId)||!clean(i.representativeName)))fail('مندوب الفاتورة غير موجود');
  if(i.customerType!=='branch'&&(i.representativeId||i.representativeName))fail('مندوب غير مطابق لنوع العميل');
 }
}
const add=(a,b)=>{const v=a+b;if(!Number.isSafeInteger(v))fail('إجمالي التقرير خارج النطاق');return v};
export function customerItemSales(db,{from='0001-01-01',to=today(),grain='day',customerId='',representativeId='',productId='',customerType=''}={}){
 date(from);date(to);if(from>to)fail('بداية الفترة بعد نهايتها');
 if(!['day','month'].includes(grain))fail('دورية التقرير غير صحيحة');
 const map=new Map(),invoices=new Map(db.invoices.filter(i=>i.status==='posted').map(i=>[i.id,i]));
 const record=(i,l,at,amount,returned)=>{
  date(at);if(at<from||at>to)return;
  const type=i.customerType||'unknown',rep=clean(i.representativeId),legacyRepKey=rep?'':clean(i.representativeName);
  if(customerId&&customerId!==i.customerId||representativeId&&rep!==representativeId||productId&&productId!==l.productId||customerType&&type!==customerType)return;
  const period=grain==='day'?at:at.slice(0,7),key=JSON.stringify([period,i.customerId,type,rep,legacyRepKey,l.productId]);
  if(!map.has(key))map.set(key,{period,customerId:i.customerId,customerName:i.customerName||i.customerId,customerType:type,representativeId:rep,representativeName:i.representativeName||'',productId:l.productId,productName:l.name||l.productId,customerNames:new Set(),representativeNames:new Set(),productNames:new Set(),sales:0,returns:0,soldUnits:0,returnedUnits:0});
  const g=map.get(key);g.customerNames.add(i.customerName||i.customerId);g.representativeNames.add(i.representativeName||rep||'');g.productNames.add(l.name||l.productId);const units=Math.round(Number(l.qty)*10000);
  if(!Number.isSafeInteger(units)||units<=0||!Number.isSafeInteger(amount)||amount<0)fail('بند تقرير غير صالح');
  if(returned){g.returns=add(g.returns,amount);g.returnedUnits=add(g.returnedUnits,units)}else{g.sales=add(g.sales,amount);g.soldUnits=add(g.soldUnits,units)}
 };
 for(const i of invoices.values())for(const l of i.lines)record(i,l,i.date,l.total,false);
 for(const r of db.returns){const i=invoices.get(r.invoiceId);if(!i||i.customerId!==r.customerId)fail('مرتجع غير مطابق');for(const l of r.lines)record(i,l,r.date,l.amount,true)}
 const rows=[...map.values()].sort((a,b)=>a.period.localeCompare(b.period)||a.customerId.localeCompare(b.customerId)||a.representativeId.localeCompare(b.representativeId)||a.productId.localeCompare(b.productId)).map(g=>({...g,customerNames:[...g.customerNames],representativeNames:[...g.representativeNames],productNames:[...g.productNames],customerName:[...g.customerNames].join(' / '),representativeName:[...g.representativeNames].filter(Boolean).join(' / '),productName:[...g.productNames].join(' / '),soldQuantity:g.soldUnits/10000,returnedQuantity:g.returnedUnits/10000,netQuantity:(g.soldUnits-g.returnedUnits)/10000,netSales:g.sales-g.returns}));
 return {rows,totals:summarizeItemSalesRows(rows),from,to,grain};
}

// Aggregate exact cents over the final selected rows, never just the visible page.
export function summarizeItemSalesRows(rows){
 const total={sales:0,returns:0,netSales:0};
 for(const r of rows){total.sales=add(total.sales,r.sales);total.returns=add(total.returns,r.returns)}
 total.netSales=add(total.sales,-total.returns);return total;
}
