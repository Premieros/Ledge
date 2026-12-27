import {customerTypeNames,customerItemSales} from './modules/customer-sales.mjs';
import {assertState,aging,alerts,summary,movements,customerBalance,invoiceBalance,chequeStatus,today,paymentAllocationAt,customerPaymentStatus} from './model.mjs';
import {workspaceAlerts} from './modules/notifications.mjs';
import {treasuryReport} from './modules/treasury.mjs';
import {paymentPlansReport} from './modules/payment-plans.mjs';
import {salesCollectionsReport} from './modules/reports.mjs';
const n=x=>(x||0)/100;
const status={received:'مستلم',cleared:'محصل',returned:'مرتد',cancelled:'ملغى'};
const sheet=(name,headers,rows,title=name,headerRow=3)=>({name,headers,rows,title,headerRow});
const names=(db,id)=>db.customers.find(c=>c.id===id)?.name||id;
const sum=(r,k)=>r.reduce((a,x)=>a+x[k],0);
export const backupName='نسخة النظام الكاملة';
const snap=(db)=>JSON.stringify(db);
const bytes=new TextEncoder();
const digest=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes.encode(s)))).map(x=>x.toString(16).padStart(2,'0')).join('');
const serialize=(s)=>JSON.stringify(s.map(x=>[x.name,x.headerRow,x.title,x.headers,x.rows]));
export function reportSheets(db,asOf=today(),from='0001-01-01',{legacy=false,customerSales=true}={}){
 const totals=summary(db,from,asOf); const all=movements(db,null,'9999-12-31');
 const balanceRows=db.customers.map(c=>[c.id,c.name,n(c.opening),n(customerBalance(db,c.id,asOf)),n(c.limit),c.channel,c.group,c.group2]);
 const movementRows=all.map((r,i)=>[r.date,r.id,r.customerId,names(db,r.customerId),r.type,r.notes,n(r.debit),n(r.credit),db.receipts.find(x=>x.id===r.id)?.method||(db.customerPayments||[]).find(x=>x.id===r.id)?.method||'',db.invoices.find(x=>x.id===r.reference)?.due||'',r.reference,i+1,r.customerId,n(r.face),i+1]);
 const archive=[];const invRows=(i)=>i.lines.map((l,j)=>[i.id,i.date,i.due,i.customerId,i.customerName,'مبيعات',l.id,l.name,l.qty,n(l.price),n(l.discount),n(l.net),i.taxRate/100,j===0?n(i.net):null,j===0?n(i.tax):null,j===0?n(i.total):null,i.notes,l.productId,i.status==='void'?'ملغاة':'محفوظة']);
 for(const i of db.invoices)archive.push(...invRows(i));
 const archivedVersions=db.versions.flatMap(v=>invRows(v.document).map(row=>[v.at,v.action,...row]));
 const returns=db.returns.flatMap(r=>r.lines.map(l=>{const i=db.invoices.find(x=>x.id===r.invoiceId),o=i?.lines.find(x=>x.id===l.lineId);return [r.id,r.date,r.invoiceId,l.lineId,l.qty,'معتمد',r.notes,l.name,null,n(o?.price),n(l.amount),'مرحّل',r.customerId,names(db,r.customerId),o?.qty??null,null,null,i?.taxRate??null,null,l.qty,n(l.amount),l.productId]}));
 const ag=aging(db,asOf).map(i=>{const linked=all.filter(r=>r.reference===i.id&&r.date<=asOf);const receipts=sum(linked.filter(r=>r.type==='تحصيل'||r.type==='تحصيل ورقة قبض'||r.type==='تخصيص دفعة مقدمة'),'credit')-sum(linked.filter(r=>r.type==='ارتداد ورقة قبض'||r.type==='عكس تحصيل'),'debit');const ret=sum(linked.filter(r=>r.type==='مرتجع مبيعات'),'credit');return [i.customerId,i.customerName,i.id,i.date,i.due,n(i.total),0,n(i.open),i.late,i.late<=0?'غير متأخر':i.late<=30?'1–30':i.late<=60?'31–60':i.late<=90?'61–90':'90+',n(receipts),n(receipts),n(ret)]});
 const statement=[];for(const c of db.customers){let running=0;for(const r of all.filter(r=>r.customerId===c.id&&r.date<=asOf)){running+=r.debit-r.credit;statement.push([c.id,c.name,r.date,r.id,r.type,n(r.debit),n(r.credit),n(running),n(r.face),r.reference,r.notes])}}
 const invoiceHeader=['رقم الفاتورة','تاريخ الفاتورة','الاستحقاق','كود العميل','اسم العميل','نوع الفاتورة','البند','بيان الصنف أو الخدمة','الكمية','سعر الوحدة','الخصم','قيمة البند','نسبة الضريبة (كسر)','قبل الضريبة','قيمة الضريبة','صافي الفاتورة','ملاحظات','باركود','الحالة'];
 const movementHeader=['التاريخ','رقم المستند','كود العميل','اسم العميل','نوع الحركة','البيان','مدين','دائن','طريقة السداد','الاستحقاق','مرجع','ترتيب','مفتاح الكشف','قيمة ورقة القبض','ترتيب داخل اليوم'];
 const last=db.invoices.filter(i=>i.status==='posted').at(-1);
 const stats=[['بداية التقرير',from],['نهاية التقرير',asOf],['إجمالي المبيعات',n(totals.sales)],['صافي المبيعات',n(totals.sales-totals.returns)],['التحصيلات الفعلية',n(totals.collections)],['نسبة التحصيل %',totals.sales>totals.returns?100*totals.collections/(totals.sales-totals.returns):0],['إجمالي مديونية العملاء',n(totals.debt)],['الفواتير غير المسددة',totals.open],['متأخرات السداد',n(totals.overdue)],['شيكات قيد التحصيل',n(totals.pending)],['أرصدة دائنة للعملاء',n(totals.credit)],['مرتجعات الفترة',n(totals.returns)]];
 const result=[
 sheet('data',['باركود','اسم المنتج','سعر الكرتونة','الحالة'],db.products.map(p=>[p.id,p.name,n(p.price),p.active?'نشط':'غير نشط']),'الأصناف والأسعار',2),
 sheet('بيانات العملاء',['كود العميل','اسم العميل','رقم الهاتف','العنوان','حد الائتمان','نظام البيع','فرعي 1','فرعي 2','الرصيد الافتتاحي','تاريخ بداية التعامل','حالة العميل','ملاحظات','الرصيد الحالي'],db.customers.map(c=>[c.id,c.name,c.phone,c.address,n(c.limit),c.channel,c.group,c.group2,n(c.opening),c.start,c.active?'نشط':'غير نشط',c.notes,n(customerBalance(db,c.id,asOf))])),
 sheet('ملخص العملاء',['المؤشر','القيمة'],stats),
 sheet('قالب فاتورة',invoiceHeader,last?invRows(last):[],'آخر فاتورة محفوظة · تفاصيل قابلة للطباعة'),
 sheet('التحصيلات',['رقم الإيصال','تاريخ القبض','رقم الفاتورة','كود العميل','اسم العميل','طريقة السداد','المبلغ المقبوض','مرجع / ملاحظات','حالة التسجيل','المبلغ المرحّل'],db.receipts.map(r=>[r.id,r.date,r.invoiceId,r.customerId,names(db,r.customerId),r.method,n(r.amount),r.notes,'مرحّل',n(r.amount)])),
 sheet('الشيكات',['رقم الإيصال','تاريخ الاستلام','رقم الفاتورة','كود العميل','اسم العميل','رقم الشيك','البنك','قيمة الشيك','تاريخ الاستحقاق','حالة الشيك','تاريخ الإجراء','ملاحظات','فحص البيانات','المبلغ المرحّل','التنبيه'],db.cheques.map(c=>[c.id,c.date,c.invoiceId,c.customerId,names(db,c.customerId),c.number,c.bank,n(c.amount),c.due,status[chequeStatus(c)],c.events.at(-1)?.date||'',c.notes,'صحيح',chequeStatus(c)==='cleared'?n(c.amount):0,chequeStatus(c)==='returned'?'مرتد':''])),
 sheet('حركة العملاء',movementHeader,movementRows),
 sheet('أعمار الديون',['كود العميل','اسم العميل','رقم الفاتورة','تاريخ الفاتورة','تاريخ الاستحقاق','قيمة الفاتورة','محصل سابق / يدوي','المتبقي','أيام التأخير','شريحة التأخير','تحصيلات جديدة','إجمالي المحصل','قيمة المرتجعات'],ag),
 sheet('كشف حساب عميل',['كود العميل','اسم العميل','التاريخ','المستند','نوع الحركة','مدين','دائن','الرصيد','قيمة ورقة القبض','مرجع','ملاحظات'],statement,'كشوف كل العملاء'),
 sheet('تنبيهات السداد',['النوع','المستند','كود العميل','العميل','الاستحقاق','مبلغ المتابعة','الأيام','الحالة'],(legacy?alerts(db,asOf,db.settings.alertDays):workspaceAlerts(db,asOf,db.settings.alertDays)).map(r=>[r.type,r.id,r.customerId,names(db,r.customerId),r.due,n(r.amount),r.days,status[r.state]||r.state])),
 sheet('سجل الحركات المجمع',movementHeader,movementRows),
 sheet('تعليمات',['البند','التفاصيل'],[['النسخة','تصدير كامل من النظام بصيغة XLSX بدون VBA. التقارير قيم محسوبة وقت التنزيل.'],['الاستعادة','هذه نسخة كاملة للقراءة والاستعادة في مساحة فارغة؛ لا تعدّل أوراقها. استخدم القالب الأصلي لتحديث البيانات.'],['الفترة','التقارير تحسب حتى '+asOf+'؛ سجلات المستندات تشمل كل التواريخ.'],['الحسابات','الشيك لا يخفض الدين إلا عند التحصيل؛ الارتداد بعد التحصيل يعيد الدين.']]),
 sheet('مرتجعات المبيعات',['رقم المرتجع','التاريخ','الفاتورة الأصلية','رقم البند','كمية المرتجع','الاعتماد','سبب / ملاحظات','الصنف','المتاح قبل المرتجع','سعر الوحدة','قيمة المرتجع شاملة الضريبة','الحالة','كود العميل','اسم العميل','الكمية الأصلية','الخصم المخصص','قبل الضريبة','نسبة الضريبة %','قيمة الضريبة','الكمية المرحلة','المبلغ المرحل','باركود'],returns),
 sheet('استدعاء فاتورة',invoiceHeader,archive,'كل الفواتير القابلة للاستدعاء'),
 sheet('أرشيف الفواتير',invoiceHeader,archive),
 sheet('سجل النسخ السابقة',['تاريخ الإجراء','الإجراء',...invoiceHeader],archivedVersions),
 sheet('سجل حالات الشيكات',['الإيصال','رقم الشيك','تاريخ الإجراء','الحالة','قيمة الورقة'],db.cheques.flatMap(c=>[[c.id,c.number,c.date,'مستلم',n(c.amount)],...c.events.map(e=>[c.id,c.number,e.date,status[e.status],n(c.amount)])])),
 sheet('إعدادات النظام',['الإعداد','القيمة'],Object.entries(db.settings)),
 sheet('أرصدة العملاء',['كود العميل','العميل','الرصيد الافتتاحي','الرصيد الحالي','حد الائتمان','نظام البيع','فرعي 1','فرعي 2'],balanceRows)
 ];
 // Preserve old v1 workbook fingerprints if no additional domain data exists.
 if(!legacy&&db.customerPayments?.length){
  const receipts=db.customerPayments;
  result.push(sheet('دفعات العملاء',['رقم القبض','التاريخ','كود العميل','اسم العميل','طريقة السداد','المبلغ المقبوض','المخصص عند التسجيل','المقدم عند التسجيل','المقدم المتبقي','الحالة','ملاحظات','رقم العكس','تاريخ العكس','سبب العكس'],receipts.map(p=>[p.id,p.date,p.customerId,p.customerName||names(db,p.customerId),p.method,n(p.amount),n(p.amount-p.unapplied),n(p.unapplied),p.reversed?0:n(paymentAllocationAt(p,'9999-12-31').unapplied),customerPaymentStatus(p)==='reversed'?'معكوس':'مرحّل',p.notes,p.reversed?.id||'',p.reversed?.date||'',p.reversed?.reason||''])));
  result.push(sheet('تخصيصات الدفعات',['رقم القبض','رقم الحركة','التاريخ','نوع الحركة','رقم الفاتورة','المبلغ','ملاحظات'],receipts.flatMap(p=>[...p.allocations.map(a=>[p.id,p.id,p.date,'تخصيص أصل القبض',a.invoiceId,n(a.amount),p.notes]),...p.applications.flatMap(e=>e.allocations.map(a=>[p.id,e.id,e.date,'تخصيص من مقدم',a.invoiceId,n(a.amount),e.notes])),...(p.reversed?[...p.reversed.allocations.map(a=>[p.id,p.reversed.id,p.reversed.date,'عكس تخصيص',a.invoiceId,n(a.amount),p.reversed.reason]),...(p.reversed.unapplied?[[p.id,p.reversed.id,p.reversed.date,'عكس مبلغ مقدم','',n(p.reversed.unapplied),p.reversed.reason]]:[])]:[])])));
 }
 if(!legacy&&db.administration){
  result.push(sheet('سجل تدقيق العمليات',['رقم العملية','التوقيت','المنفذ','الدور','العملية','نوع المستند','المستند','التاريخ'],db.administration.audit.map(a=>[a.id,a.recordedAt,a.actor.id,a.actor.role,a.action,a.source.kind,a.source.id,a.source.date])));
  if(db.administration.closes.length)result.push(sheet('الفترات المغلقة',['الرقم','حتى تاريخ','المنفذ','مدين','دائن','المبيعات','التحصيلات','صافي المديونية'],db.administration.closes.map(c=>[c.id,c.through,c.actor.id,n(c.snapshot.totals.debits),n(c.snapshot.totals.credits),n(c.snapshot.totals.sales),n(c.snapshot.totals.collections),n(c.snapshot.totals.netReceivable)])));
 }
 if(!legacy&&db.adjustments.some(a=>a.kind==='documented-adjustment-v1'))result.push(sheet('تسويات العملاء',['المستند','العميل','التاريخ','مدين','دائن','الفاتورة','مرجع الإثبات','سبب','عكس أصل'],db.adjustments.filter(a=>a.kind==='documented-adjustment-v1').map(a=>[a.id,a.customerId,a.date,n(a.debit),n(a.credit),a.reference,a.evidenceRef,a.notes,a.reverses||''])));
 if(!legacy&&db.treasury){
  const t=treasuryReport(db,asOf);
  result.push(sheet('الخزينة والبنوك',['رقم الحساب','الاسم','النوع','افتتاحي','وارد','صادر','الرصيد','غير مطابق','الحالة'],t.accounts.map(a=>[a.id,a.name,a.kind==='cash'?'خزينة':'بنك',n(a.opening),n(a.inflow),n(a.outflow),n(a.balance),a.unmatchedCount,a.active?'نشط':'موقوف'])));
  result.push(sheet('حركات الخزينة',['معرف الحركة','المصدر','التاريخ','النوع','رقم الحساب','المبلغ','طريقة السداد','مطابق'],t.rows.map(x=>[x.id,x.sourceId,x.date,x.type,x.accountId||'غير مخصص',n(x.amount),x.method||'',x.reconciled?'نعم':'لا'])));
  result.push(sheet('مطابقات البنوك',['الرقم','الحركة','البنك','مرجع الكشف','تاريخ الكشف','تاريخ المطابقة','المبلغ','البيان'],db.treasury.reconciliations.map(x=>[x.id,x.movementId,x.accountId,x.statementId,x.statementDate,x.checkedOn,n(x.amount),x.reason])));
  result.push(sheet('تخصيصات الخزينة',['المستند','الحساب','تاريخ التخصيص','البيان'],db.treasury.sourceLinks.map(x=>[x.sourceKey,x.accountId,x.assignedOn,x.reason])));
 }
 if(!legacy&&db.paymentPlans?.length){
  const p=paymentPlansReport(db,{asOf});
  result.push(sheet('خطط التحصيل',['الخطة','الفاتورة','العميل','الحالة','المتبقي','المخطط','غير المخطط','متأخر','مستحق اليوم'],p.plans.map(x=>[x.id,x.invoiceId,x.customerName,x.status,x.invoiceOutstanding===null?'':n(x.invoiceOutstanding),x.plannedOutstanding===null?'':n(x.plannedOutstanding),x.unplannedOutstanding===null?'':n(x.unplannedOutstanding),x.overdueOutstanding===null?'':n(x.overdueOutstanding),x.dueTodayOutstanding===null?'':n(x.dueTodayOutstanding)])));
  result.push(sheet('سجل وعود التحصيل',['الخطة','الفاتورة','تاريخ التسجيل','العميل','الحالة','معرف الوعد','الاستحقاق','المبلغ','ملاحظات'],db.paymentPlans.flatMap(x=>x.installments.length?x.installments.map(i=>[x.id,x.invoiceId,x.createdOn,x.customerName,x.state,i.id,i.due,n(i.amount),x.notes]):[[x.id,x.invoiceId,x.createdOn,x.customerName,x.state,'','','',x.notes]])));
 }
 if(!legacy){
  const report=salesCollectionsReport(db,{from,to:asOf});
  const headers=['الكود','البيان','عدد الفواتير','إجمالي المبيعات','المرتجعات','صافي المبيعات','القبض','الشيكات المحصلة','عكس القبض','الشيكات المرتدة','صافي التحصيل'];
  for(const [key,name] of [['byCustomer','تقرير حسب العميل'],['byItem','تقرير حسب الصنف'],['byRepresentative','تقرير حسب المندوب'],['byDate','تقرير يومي']])result.push(sheet(name,headers,report[key].map(g=>[g.id||'',g.name,g.invoiceCount,n(g.sales),n(g.returns),n(g.netSales),n(g.directCollections),n(g.chequeCollections),n(g.receiptReversals),n(g.chequeReversals),n(g.netCollections)])));
 }
 if(!legacy&&customerSales){
  result.push(sheet('تصنيف العملاء والمناديب',['كود العميل','اسم العميل','نوع العميل','كود المندوب','اسم المندوب'],db.customers.flatMap(c=>(c.representatives?.length?c.representatives:[{}]).map(r=>[c.id,c.name,customerTypeNames[c.customerType||'unknown'],r.id||'',r.name||'']))));
  const headers=['الفترة','كود العميل','العميل','نوع العميل','كود المندوب','المندوب','باركود','الصنف','كمية البيع','كمية المرتجع','صافي الكمية','المبيعات','المرتجعات','صافي المبيعات'];
  for(const [grain,name] of [['day','مبيعات أصناف العملاء يومي'],['month','مبيعات أصناف العملاء شهري']])result.push(sheet(name,headers,customerItemSales(db,{from,to:asOf,grain}).rows.map(r=>[r.period,r.customerId,r.customerName,customerTypeNames[r.customerType],r.representativeId,r.representativeName,r.productId,r.productName,r.soldQuantity,r.returnedQuantity,r.netQuantity,n(r.sales),n(r.returns),n(r.netSales)])));
 }
 return result;
}
function normalizedRows(s){const rows=Array.from({length:s.headerRow-1},(_,i)=>i===0?[s.title]:[]);if(s.headerRow===2&&s.name==='data')rows[0]=[s.title];rows.push(s.headers,...s.rows);return rows}
const normalized=(rows)=>{let a=Array.from(rows||[],r=>{let x=Array.from(r||[],v=>v===null||v===undefined?'':v);while(x.length&&x.at(-1)==='')x.pop();return x});while(a.length&&!a.at(-1).length)a.pop();return a};
const fingerprint=async sheets=>digest(JSON.stringify(sheets.map(s=>[s.name,normalized(normalizedRows(s))])));
export async function fullWorkbook(db,asOf=today(),from='0001-01-01'){
 assertState(db);const sheets=reportSheets(db,asOf,from), snapshot=snap(db);const chunks=[];for(let i=0;i<snapshot.length;){let end=Math.min(snapshot.length,i+12000);if(end<snapshot.length&&/[\uD800-\uDBFF]/.test(snapshot[end-1]))end--;chunks.push(snapshot.slice(i,end));i=end}
 const rows=[['schema','ledge-full-v3'],['asOf',asOf],['from',from],['sha256',await digest(snapshot)],['sheetsSha256',await fingerprint(sheets)],...chunks.map((s,i)=>['part '+(i+1),s])];
 return makeWorkbook([...sheets,sheet(backupName,['المفتاح','القيمة'],rows,'نسخة كاملة للاستعادة · لا تعدّل هذه الورقة')]);
}
export async function restoreWorkbook({sheets}){
 const b=sheets[backupName];if(!b)return null;const rows=b.slice(3).filter(r=>r?.[0]);const m=new Map(rows);
 if(!['ledge-full-v1','ledge-full-v2','ledge-full-v3'].includes(m.get('schema')))throw Error('إصدار نسخة Excel الكاملة غير مدعوم');
 const parts=rows.filter(r=>String(r[0]).startsWith('part '));if(parts.some((r,i)=>r[0]!=='part '+(i+1)))throw Error('أجزاء نسخة Excel غير كاملة');
 const raw=parts.map(r=>r[1]).join('');if(await digest(raw)!==m.get('sha256'))throw Error('نسخة Excel الكاملة تالفة أو معدلة');
 const db=assertState(JSON.parse(raw));const expected=reportSheets(db,m.get('asOf'),m.get('from'),{legacy:m.get('schema')==='ledge-full-v1',customerSales:m.get('schema')==='ledge-full-v3'});
 const actual=await digest(JSON.stringify(expected.map(s=>[s.name,normalized(sheets[s.name])])));
 if(actual!==m.get('sheetsSha256')||await fingerprint(expected)!==actual)throw Error('تم تعديل أوراق نسخة Excel الكاملة. استخدم قالب التحديث الأصلي أو نسخة كاملة غير معدلة.');
 return db;
}
const xmlEscape=s=>String(s??'').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const col=i=>{let s='';for(i++;i>0;i=Math.floor((i-1)/26))s=String.fromCharCode(65+(i-1)%26)+s;return s};
const xmlHead='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
function worksheet(s){
 const rows=normalizedRows(s),width=Math.max(1,s.headers.length),end=col(width-1);
 const cells=rows.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((v,j)=>{if(v===null||v===undefined||v==='')return '';const ref=col(j)+(i+1),style=i===s.headerRow-1?1:i===0?2:typeof v==='number'?3:0;
 return typeof v==='number'&&Number.isFinite(v)?'<c r="'+ref+'" s="'+style+'"><v>'+v+'</v></c>':'<c r="'+ref+'" s="'+style+'" t="inlineStr"><is><t xml:space="preserve">'+xmlEscape(v)+'</t></is></c>'}).join('')+'</row>').join('');
 return xmlHead+'<worksheet xmlns="'+ns+'"><sheetViews><sheetView rightToLeft="1" workbookViewId="0"><pane ySplit="'+s.headerRow+'" topLeftCell="A'+(s.headerRow+1)+'" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="18"/><cols>'+s.headers.map((h,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+Math.min(42,Math.max(16,String(h).length*1.3))+'" customWidth="1"/>').join('')+'</cols><sheetData>'+cells+'</sheetData><autoFilter ref="A'+s.headerRow+':'+end+Math.max(s.headerRow,rows.length)+'"/><pageMargins left="0.3" right="0.3" top="0.5" bottom="0.5" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>';
}
const styles=xmlHead+'<styleSheet xmlns="'+ns+'"><fonts count="3"><font><sz val="11"/><name val="Arial"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Arial"/></font><font><b/><sz val="15"/><name val="Arial"/><color rgb="FF17324D"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF17324D"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFill="1" applyFont="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
const crcTable=Uint32Array.from({length:256},(_,i)=>{for(let j=0;j<8;j++)i=(i&1)?0xedb88320^(i>>>1):i>>>1;return i>>>0});
function zip(files){
 let pos=0,local=[],central=[];const put=(view,offset,v,size=4)=>size===2?view.setUint16(offset,v,true):view.setUint32(offset,v,true);
 for(const [name,value] of Object.entries(files)){const nameBytes=bytes.encode(name),data=bytes.encode(value);let crc=0xffffffff;for(const x of data)crc=crcTable[(crc^x)&255]^(crc>>>8);crc=(crc^0xffffffff)>>>0;
 const h=new Uint8Array(30+nameBytes.length),v=new DataView(h.buffer);put(v,0,0x04034b50);put(v,4,20,2);put(v,14,crc);put(v,18,data.length);put(v,22,data.length);put(v,26,nameBytes.length,2);h.set(nameBytes,30);
 const c=new Uint8Array(46+nameBytes.length),w=new DataView(c.buffer);put(w,0,0x02014b50);put(w,4,20,2);put(w,6,20,2);put(w,16,crc);put(w,20,data.length);put(w,24,data.length);put(w,28,nameBytes.length,2);put(w,42,pos);c.set(nameBytes,46);
 local.push(h,data);central.push(c);pos+=h.length+data.length;
 }
 const total=central.reduce((n,x)=>n+x.length,0),tail=new Uint8Array(22),v=new DataView(tail.buffer);put(v,0,0x06054b50);put(v,8,central.length,2);put(v,10,central.length,2);put(v,12,total);put(v,16,pos);
 if(pos+total+22>25_000_000)throw Error('حجم Excel تجاوز 25 ميجابايت؛ نزّل النسخة الاحتياطية JSON بدلاً من ذلك');
 const out=new Uint8Array(pos+total+22);let offset=0;for(const c of [...local,...central,tail]){out.set(c,offset);offset+=c.length}return out;
}
export function makeWorkbook(sheets){
 const files={};files['[Content_Types].xml']=xmlHead+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+sheets.map((_,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'</Types>';
 files['_rels/.rels']=xmlHead+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>';
 files['xl/workbook.xml']=xmlHead+'<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><bookViews><workbookView/></bookViews><sheets>'+sheets.map((s,i)=>'<sheet name="'+xmlEscape(s.name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets></workbook>';
 files['xl/_rels/workbook.xml.rels']=xmlHead+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+sheets.map((_,i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join('')+'<Relationship Id="rId'+(sheets.length+1)+'" Type="'+rel+'/styles" Target="styles.xml"/></Relationships>';
 files['xl/styles.xml']=styles;sheets.forEach((s,i)=>{files['xl/worksheets/sheet'+(i+1)+'.xml']=worksheet(s)});return zip(files);
}
