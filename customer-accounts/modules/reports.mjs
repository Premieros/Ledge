// Read-only sales/collections reporting over the canonical Ledge document snapshots.
// No current master-data lookups, inferred representatives, or invented item allocations.
// Use explicit date validation and Cairo business day without depending on a mutable facade.
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const date=s=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(s||'')||Number.isNaN(Date.parse(s))||new Date(s+'T00:00:00Z').toISOString().slice(0,10)!==s)throw Error('التاريخ غير صحيح');return s};

const UNKNOWN_REP='مندوب غير محدد';
const UNALLOCATED_ITEM='تحصيل غير موزع على صنف';
const clean=v=>String(v??'').trim();
const requireText=(value,what)=>{const v=clean(value);if(!v)throw Error(what+' غير موجود في السجل');return v};
const cents=(value,what)=>{if(!Number.isSafeInteger(value)||value<0)throw Error('مبلغ غير صالح: '+what);return value};
const quantity=(value,what)=>{if(!Number.isFinite(value)||value<=0)throw Error('كمية غير صالحة: '+what);return value};
const plus=(a,b)=>{const v=a+b;if(!Number.isSafeInteger(v))throw Error('إجمالي التقرير يتجاوز النطاق المالي الآمن');return v};
const explicitRepresentative=row=>{
 const id=clean(row.representativeId),name=clean(row.representativeName);
 return id||name?{key:id?(row.customerType==='branch'?'branch:'+JSON.stringify([row.customerId,id]):'id:'+id):'name:'+name,id:id||null,name:row.customerType==='branch'&&id?(name||id)+' · '+(clean(row.customerName)||row.customerId):(name||id)}:null;
};
const missingRep={key:'missing',id:null,name:UNKNOWN_REP};
const noItem={key:'unallocated',id:null,name:UNALLOCATED_ITEM};
const snapshotCustomer=i=>({key:'id:'+requireText(i.customerId,'كود العميل'),id:i.customerId,name:clean(i.customerName)||'عميل دون اسم محفوظ ('+i.customerId+')'});
const snapshotItem=l=>({key:'id:'+requireText(l.productId,'كود الصنف'),id:l.productId,name:clean(l.name)||'صنف دون اسم محفوظ ('+l.productId+')'});
const summary=()=>({invoiceCount:0,returnCount:0,receiptCount:0,receiptReversalCount:0,receiptReversals:0,chequeCollectionCount:0,chequeReversalCount:0,chequeReceiptCount:0,uncollectedChequeReturnCount:0,chequeCancellationCount:0,sales:0,returns:0,netSales:0,directCollections:0,chequeCollections:0,chequeReversals:0,netCollections:0,chequeReceivedFace:0,uncollectedChequeReturnedFace:0,cancelledChequeFace:0,soldQuantity:0,returnedQuantity:0});
function accumulate(rows){
 const r=summary(),invoices=new Set(),returns=new Set();
 for(const x of rows){
  const {kind,amount,qty,documentId}=x;
  if(kind==='sale'){invoices.add(documentId);r.sales=plus(r.sales,amount);r.soldQuantity+=qty}
  else if(kind==='sale-return'){returns.add(documentId);r.returns=plus(r.returns,amount);r.returnedQuantity+=qty}
  else if(kind==='receipt'){r.receiptCount++;r.directCollections=plus(r.directCollections,amount)}
  else if(kind==='receipt-reversal'){r.receiptReversalCount++;r.receiptReversals=plus(r.receiptReversals,amount)}
  else if(kind==='cheque-cleared'){r.chequeCollectionCount++;r.chequeCollections=plus(r.chequeCollections,amount)}
  else if(kind==='cheque-reversal'){r.chequeReversalCount++;r.chequeReversals=plus(r.chequeReversals,amount)}
  else if(kind==='cheque-received'){r.chequeReceiptCount++;r.chequeReceivedFace=plus(r.chequeReceivedFace,amount)}
  else if(kind==='cheque-uncollected-return'){r.uncollectedChequeReturnCount++;r.uncollectedChequeReturnedFace=plus(r.uncollectedChequeReturnedFace,amount)}
  else if(kind==='cheque-cancelled'){r.chequeCancellationCount++;r.cancelledChequeFace=plus(r.cancelledChequeFace,amount)}
 }
 r.invoiceCount=invoices.size;r.returnCount=returns.size;
 r.netSales=plus(r.sales,-r.returns);r.netCollections=plus(plus(plus(r.directCollections,r.chequeCollections),-r.chequeReversals),-r.receiptReversals);
 return r;
}
function grouped(rows,dimension){
 const groups=new Map();
 for(const row of rows){
  const d=dimension==='day'?{key:row.date,id:row.date,name:row.date}:row[dimension];
  if(!groups.has(d.key))groups.set(d.key,{dimension:d,names:new Set(),rows:[]});
  const g=groups.get(d.key);g.dimension=d;g.names.add(d.name);g.rows.push(row);
 }
 return [...groups.values()].map(g=>({key:g.dimension.key,id:g.dimension.id,name:g.dimension.name,snapshotNames:[...g.names],...accumulate(g.rows)})).sort((a,b)=>a.key.localeCompare(b.key,'en'));
}
/**
 * Amounts are integer minor currency units. Period bounds are inclusive business dates.
 * This is a report over current posted snapshots (void invoices omitted), not a version-time replay.
 * A collection is credited on the receipt/clearing date, not the invoice date. Return of a
 * previously cleared cheque is a reversal on its return date; a never-cleared cheque has no collection.
 * Group by originating invoice sales representative, never infer the actual collector.
 * Collection movements are intentionally unallocated to items, since no per-line allocations exist.
 */
export function salesCollectionsReport(db,{from='0001-01-01',to=today()}={}){
 date(from);date(to);if(from>to)throw Error('بداية الفترة بعد نهايتها');
 const allInvoices=new Map();
 for(const i of db.invoices){
  if(allInvoices.has(i.id))throw Error('رقم فاتورة مكرر');
  allInvoices.set(i.id,i);
 }
 const rows=[];
 const add=({kind,document,invoice,line=null,at=document.date,amount,qty=0,eventIndex=null})=>{
  date(at);if(at<from||at>to)return;
  const representative=explicitRepresentative(invoice)||missingRep;
  const actor=explicitRepresentative(document===invoice?{}:document);
  rows.push({
   kind,documentId:requireText(document.id,'رقم المستند'),invoiceId:invoice.id,lineId:line?.lineId??line?.id??null,eventIndex,date:at,
   customer:snapshotCustomer(invoice),item:line?snapshotItem(line):{...noItem},
   representative:{...representative},movementRepresentative:actor&&{...actor},
   amount:cents(amount,document.id),qty,method:kind==='receipt'?clean(document.method):null
  });
 };
 const linked=document=>{
  const i=allInvoices.get(document.invoiceId);
  if(!i||i.status!=='posted'||i.customerId!==document.customerId)throw Error('حركة لا تطابق فاتورتها: '+document.id);
  return i;
 };
 for(const i of db.invoices){
  if(i.status==='void')continue;
  if(i.status!=='posted')throw Error('حالة فاتورة غير صالحة: '+i.id);
  date(i.date);
  if(i.date<from||i.date>to)continue;
  let sum=0;for(const l of i.lines){
   sum=plus(sum,cents(l.total,i.id));add({kind:'sale',document:i,invoice:i,line:l,amount:l.total,qty:quantity(l.qty,i.id)});
  }
  if(sum!==cents(i.total,i.id))throw Error('إجمالي بنود الفاتورة غير مطابق: '+i.id);
 }
 for(const r of db.returns){
  const i=linked(r);date(r.date);if(r.date<i.date)throw Error('تاريخ مرتجع غير صالح: '+r.id);
  if(r.date<from||r.date>to)continue;
  let sum=0;for(const l of r.lines){
   sum=plus(sum,cents(l.amount,r.id));add({kind:'sale-return',document:r,invoice:i,line:l,amount:l.amount,qty:quantity(l.qty,r.id)});
  }
  if(sum!==cents(r.amount,r.id))throw Error('إجمالي بنود المرتجع غير مطابق: '+r.id);
 }
 for(const r of db.receipts){
  const i=linked(r);date(r.date);if(r.date<i.date)throw Error('تاريخ تحصيل غير صالح: '+r.id);
  add({kind:'receipt',document:r,invoice:i,amount:r.amount});
 }
 // A multi-allocation receipt is counted once, not once per invoice. An
 // advance allocation is a zero-net ledger transfer, not another collection.
 for(const p of db.customerPayments||[]){
  const origin=p.allocations.length===1&&p.unapplied===0?allInvoices.get(p.allocations[0].invoiceId):null;
  const source=p.allocations.length?allInvoices.get(p.allocations[0].invoiceId):null;
  if(p.allocations.some(a=>{const i=allInvoices.get(a.invoiceId);return !i||i.status!=='posted'||i.customerId!==p.customerId}))throw Error('قبض غير مطابق للفواتير: '+p.id);
  const addPayment=(kind,at,id)=>{
   date(at);if(at<from||at>to)return;
   rows.push({kind,documentId:requireText(id,'رقم القبض'),invoiceId:origin?.id||null,lineId:null,eventIndex:null,date:at,
     customer:{key:'id:'+requireText(p.customerId,'كود العميل'),id:p.customerId,name:clean(p.customerName)||clean(source?.customerName)||'عميل دون اسم محفوظ ('+p.customerId+')'},
     item:{...noItem},representative:{...(origin?explicitRepresentative(origin)||missingRep:missingRep)},movementRepresentative:explicitRepresentative(p),amount:cents(p.amount,p.id),qty:0,method:p.method});
  };
  addPayment('receipt',p.date,p.id);
  if(p.reversed)addPayment('receipt-reversal',p.reversed.date,p.reversed.id);
 }
 for(const c of db.cheques){
  const i=linked(c);date(c.date);if(c.date<i.date)throw Error('تاريخ شيك غير صالح: '+c.id);
  add({kind:'cheque-received',document:c,invoice:i,amount:c.amount});
  let prior='received',priorDate=c.date;
  for(const [eventIndex,e] of c.events.entries()){
   date(e.date);
   if(e.date<priorDate||!({received:['cleared','returned','cancelled'],cleared:['returned']}[prior]||[]).includes(e.status))throw Error('تاريخ حالة شيك غير صالح: '+c.id);
   const kind=e.status==='cleared'?'cheque-cleared':e.status==='cancelled'?'cheque-cancelled':prior==='cleared'?'cheque-reversal':'cheque-uncollected-return';
   add({kind,document:c,invoice:i,at:e.date,amount:c.amount,eventIndex});
   prior=e.status;priorDate=e.date;
  }
 }
 rows.sort((a,b)=>a.date.localeCompare(b.date)||a.documentId.localeCompare(b.documentId)||((a.eventIndex??-1)-(b.eventIndex??-1))||String(a.lineId??'').localeCompare(String(b.lineId??''))||a.kind.localeCompare(b.kind));
 return {from,to,summary:accumulate(rows),byCustomer:grouped(rows,'customer'),byItem:grouped(rows,'item'),byDate:grouped(rows,'day'),byRepresentative:grouped(rows,'representative'),rows,
  definitions:{sales:'إجمالي الفواتير المرحلة شامل الضريبة بعد الخصم، دون الملغاة',netSales:'المبيعات مطروحاً منها المرتجعات بتاريخ المرتجع',collections:'التحصيلات النقدية/البطاقات/التحويلات + الشيكات المحصلة - ارتداد الشيك المحصل - عكس القبض. تخصيص المقدم لا يعد قبضاً جديداً',chequeFace:'استلام الورقة أو إلغاء/ارتداد ورقة غير محصلة لا يدخل في التحصيل',itemCollections:'غير موزعة على صنف؛ لا توجد مخصصات قبض لكل بند',representative:'مندوب الفاتورة المسجل، وليس بالضرورة منفذ التحصيل؛ المندوب المفقود يظهر بوضوح',period:'تواريخ الحركات الفعلية في الفترة شاملة البداية والنهاية؛ الفواتير الحالية المرحلة فقط، وليس إعادة بناء نسخة تاريخية',excluded:'الأرصدة الافتتاحية والتسويات ليست مبيعات أو تحصيلات'}};
}

// Each movement belongs to one group in the selected dimension. Only money
// is additive across groups; invoice counts are deliberately not summed.
export function summarizeSalesCollectionGroups(groups){
 const total={sales:0,returns:0,netSales:0,netCollections:0};
 for(const g of groups){total.sales=plus(total.sales,g.sales);total.returns=plus(total.returns,g.returns);total.netCollections=plus(total.netCollections,g.netCollections)}
 total.netSales=plus(total.sales,-total.returns);return total;
}
