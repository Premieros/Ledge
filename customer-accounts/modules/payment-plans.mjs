// Scheduled promises are administrative records, not receipts, bank movements or ledger postings.
// All values are integer cents; amounts paid come only from canonical invoiceBalance as of a business date.
import {cents,date,fail,text,today} from './core.mjs';
import {invoiceBalance} from './ledger.mjs';

const add=(a,b)=>cents(a+b);
const positive=(n)=>{cents(n);if(n<=0)fail('قيمة الدفعة الموعودة يجب أن تكون أكبر من صفر');return n};
const rows=db=>{
 const list=db.paymentPlans??[];
 if(!Array.isArray(list))fail('خطة الدفعات غير صالحة');
 return list;
};
const findInvoice=(db,id)=>db.invoices.find(i=>i.id===id);
const sortInstallments=(items)=>[...items].sort((a,b)=>a.due.localeCompare(b.due)||a.id.localeCompare(b.id,'en'));
const validateInstallments=(items,createdOn,baseline)=>{
 if(!Array.isArray(items)||!items.length)fail('أدخل دفعة موعودة واحدة على الأقل');
 const used=new Set();
 const schedule=items.map(i=>{
  const id=text(i.id,'معرف الدفعة'),due=date(i.due),amount=positive(i.amount);
  if(used.has(id))fail('معرف دفعة مكرر');used.add(id);
  if(due<createdOn)fail('تاريخ الوعد يسبق تاريخ تسجيل الخطة');
  return {id,due,amount};
 });
 const total=schedule.reduce((n,i)=>add(n,i.amount),0);
 if(total>baseline)fail('إجمالي الوعود يتجاوز المتبقي على الفاتورة وقت إعداد الخطة');
 return sortInstallments(schedule);
};
const latest=(db,invoiceId,asOf='9999-12-31')=>rows(db).filter(p=>p.invoiceId===invoiceId&&p.createdOn<=asOf).at(-1);
/**
 * Validate optional plan history before writes or import. Missing/void original invoices are
 * deliberately not deleted from plan history; projection flags them unavailable.
 */
export function assertPaymentPlans(db){
 const ids=new Set(),previous=new Map();
 for(const p of rows(db)){
  if(!p||typeof p!=='object')fail('سجل خطة غير صالح');
  const id=text(p.id,'معرف الخطة'),invoiceId=text(p.invoiceId,'رقم الفاتورة'),createdOn=date(p.createdOn);
  if(ids.has(id))fail('معرف خطة مكرر');ids.add(id);
  const prior=previous.get(invoiceId);
  if((p.supersedes??null)!==(prior?.id??null)||prior&&createdOn<prior.createdOn)fail('تسلسل إصدارات خطة الدفعات غير صالح');
  text(p.customerId,'كود العميل');text(p.customerName,'اسم العميل المحفوظ');date(p.invoiceDate);positive(p.invoiceTotal);
  if(p.invoiceDate>createdOn)fail('تاريخ الخطة يسبق الفاتورة');
  if(!['planned','cancelled'].includes(p.state))fail('حالة خطة غير صالحة');
  if(p.state==='planned'){
   positive(p.baselineOutstanding);
   validateInstallments(p.installments,createdOn,p.baselineOutstanding);
  }else{
   if(!prior||prior.state!=='planned'||p.installments?.length!==0||p.baselineOutstanding!==0)fail('إلغاء خطة غير صالح');
   if(p.customerId!==prior.customerId||p.customerName!==prior.customerName||p.invoiceDate!==prior.invoiceDate||p.invoiceTotal!==prior.invoiceTotal)fail('سجل إلغاء لا يطابق الخطة السابقة');
  }
  previous.set(invoiceId,p);
 }
 return db;
}
/**
 * Append a new immutable schedule revision. It can cover all or part of the outstanding amount;
 * uncovered balance is shown separately. Rescheduling never rewrites a prior schedule.
 * This function deliberately mutates only optional paymentPlans. Call inside the local repository
 * transaction when UI is integrated. It creates no finance records or movement.
 */
export function savePaymentPlan(db,input,{createdOn=today()}={}){
 assertPaymentPlans(db);
 const id=text(input.id,'معرف الخطة'),invoiceId=text(input.invoiceId,'رقم الفاتورة'),at=date(createdOn);
 if(rows(db).some(x=>x.id===id))fail('معرف الخطة مستخدم بالفعل');
 const i=findInvoice(db,invoiceId);
 if(!i||i.status!=='posted')fail('اختر فاتورة مبيعات قائمة وغير ملغاة');
 if(at<i.date)fail('تاريخ تسجيل الخطة يسبق الفاتورة');
 const prior=latest(db,invoiceId);
 if(prior&&at<prior.createdOn)fail('لا يمكن تسجيل إصدار أقدم من إصدار الخطة الحالي');
 const baseline=invoiceBalance(db,invoiceId,at);
 positive(baseline);
 const entry={id,invoiceId,customerId:text(i.customerId,'كود العميل'),customerName:text(i.customerName,'اسم العميل المحفوظ'),invoiceDate:date(i.date),invoiceTotal:positive(i.total),createdOn:at,supersedes:prior?.id??null,state:'planned',baselineOutstanding:baseline,installments:validateInstallments(input.installments,at,baseline),notes:String(input.notes??'')};
 const candidate=[...rows(db),entry];assertPaymentPlans({...db,paymentPlans:candidate});
 db.paymentPlans=candidate;return structuredClone(entry);
}
/** Administrative cancellation preserves the original promise and does not cancel the invoice. */
export function cancelPaymentPlan(db,{id,invoiceId,notes=''},{createdOn=today()}={}){
 assertPaymentPlans(db);id=text(id,'معرف الإلغاء');invoiceId=text(invoiceId,'رقم الفاتورة');const at=date(createdOn);
 if(rows(db).some(x=>x.id===id))fail('معرف الخطة مستخدم بالفعل');
 const prior=latest(db,invoiceId);
 if(!prior||prior.state!=='planned')fail('لا توجد خطة قائمة لإلغائها');
 if(at<prior.createdOn)fail('لا يمكن إلغاء الخطة بتاريخ يسبق تسجيلها');
 const entry={id,invoiceId,customerId:prior.customerId,customerName:prior.customerName,invoiceDate:prior.invoiceDate,invoiceTotal:prior.invoiceTotal,createdOn:at,supersedes:prior.id,state:'cancelled',baselineOutstanding:0,installments:[],notes:String(notes??'')};
 const candidate=[...rows(db),entry];assertPaymentPlans({...db,paymentPlans:candidate});
 db.paymentPlans=candidate;return structuredClone(entry);
}
/**
 * Project active schedule at inclusive date against recorded outstanding balance.
 * Existing collections reduce promises FIFO by due date; a reversal can reopen a promise.
 * No cash is moved and no automatic receipt is generated. Historical dates select their historical
 * schedule revision; balances use currently recorded ledger movements up to that business date.
 * Without a historical invoice version resolver a void/deleted/edited invoice is flagged, not
 * silently recomputed against a different document.
 */
function projectPlan(db,plan,history,asOf){
 if(!plan)return null;
 const invoiceId=plan.invoiceId,snapshot=structuredClone(plan);history=history.map(p=>structuredClone(p));
 const result={...snapshot,history,asOf,status:plan.state,invoiceOutstanding:null,plannedOutstanding:null,unplannedOutstanding:null,overdueOutstanding:null,dueTodayOutstanding:null,installments:[]};
 if(plan.state==='cancelled')return result;
 const i=findInvoice(db,invoiceId);
 if(!i||i.status!=='posted'||i.date>asOf)return {...result,status:'invoice-unavailable'};
 if(i.customerId!==plan.customerId||i.date!==plan.invoiceDate||i.total!==plan.invoiceTotal)return {...result,status:'invoice-changed'};
 const balance=invoiceBalance(db,invoiceId,asOf);if(balance===null)return {...result,status:'invoice-unavailable'};
 cents(balance);const outstanding=Math.max(0,balance);
 // Net reduction from the plan baseline; if a cleared cheque returned, reduction shrinks.
 let reduction=Math.max(0,plan.baselineOutstanding-outstanding);
 let plannedOutstanding=0,overdueOutstanding=0,dueTodayOutstanding=0;
 const installments=sortInstallments(plan.installments).map(s=>{
  const covered=Math.min(s.amount,reduction);reduction-=covered;
  const remaining=s.amount-covered;
  const status=remaining===0?'covered':s.due<asOf?'overdue':s.due===asOf?'due':'upcoming';
  plannedOutstanding=add(plannedOutstanding,remaining);
  if(status==='overdue')overdueOutstanding=add(overdueOutstanding,remaining);
  if(status==='due')dueTodayOutstanding=add(dueTodayOutstanding,remaining);
  return {...s,covered,remaining,status,progress:covered===0?'uncovered':remaining===0?'covered':'partial'};
 });
 if(plannedOutstanding>outstanding)fail('خطة الدفعات لا تطابق رصيد الفاتورة');
 return {...result,status:outstanding===0?'settled':plannedOutstanding===0?'promises-covered':overdueOutstanding?'overdue':dueTodayOutstanding?'due':'upcoming',invoiceOutstanding:outstanding,plannedOutstanding,unplannedOutstanding:outstanding-plannedOutstanding,overdueOutstanding,dueTodayOutstanding,installments};
}
export function paymentPlanForInvoice(db,invoiceId,{asOf=today()}={}){
 assertPaymentPlans(db);date(asOf);
 const history=rows(db).filter(p=>p.invoiceId===invoiceId&&p.createdOn<=asOf);
 return projectPlan(db,history.at(-1),history,asOf);
}
/** List one revision per invoice as-of, including cancelled/unavailable history with explicit status. */
export function paymentPlansReport(db,{asOf=today()}={}){
 assertPaymentPlans(db);date(asOf);
 const groups=new Map();for(const p of rows(db))if(p.createdOn<=asOf){if(!groups.has(p.invoiceId))groups.set(p.invoiceId,[]);groups.get(p.invoiceId).push(p)}
 const plans=[...groups.keys()].sort().map(id=>{const history=groups.get(id);return projectPlan(db,history.at(-1),history,asOf)});
 const summary={count:plans.length,activeCount:0,unavailableCount:0,cancelledCount:0,invoiceOutstanding:0,plannedOutstanding:0,unplannedOutstanding:0,overdueOutstanding:0,dueTodayOutstanding:0};
 for(const p of plans){
  if(p.status==='cancelled'){summary.cancelledCount++;continue}
  if(p.invoiceOutstanding===null){summary.unavailableCount++;continue}
  if(p.invoiceOutstanding>0)summary.activeCount++;
  for(const k of ['invoiceOutstanding','plannedOutstanding','unplannedOutstanding','overdueOutstanding','dueTodayOutstanding'])summary[k]=add(summary[k],p[k]);
 }
 return {asOf,summary,plans,definition:'وعود تحصيل إدارية؛ تغطية المتبقي تحسب من الحركات المسجلة حتى تاريخ التقرير ولا تنشئ تحصيلاً أو حركة خزينة'};
}
