import {parseBranchWorkbook} from './branch-xlsx.mjs';
import {addSources,calendarMonths,compareOutlets,fingerprint} from './branch-batch.mjs';

export function createExcel({e,n,money,title,table,refresh}){
 let files=[],month='',message='',busy=null;
 const display=v=>v==null?'غير مسجّل':money(v);
 const movement=r=>[r.sales,r.deposit,r.debt].some(x=>Number.isFinite(x)&&x!==0);
 const reset=()=>{files=[];month='';message='';busy=null;};
 function render(cutoff){
  const eligible=files.map(f=>({...f,daily:f.daily.filter(r=>r.date<=cutoff)}));
  const future=files.reduce((count,f)=>count+f.daily.filter(r=>r.date>cutoff&&movement(r)).length,0);
  const months=calendarMonths(eligible);if(!months.includes(month))month=months[0]||'';
  const rows=month?compareOutlets(eligible,month).filter(x=>x.activeDays||Number.isFinite(x.debt)&&x.debt!==0):[];
  return title('تقارير الفروع من Excel','مرجع للبيانات السابقة، منفصل عن المبيعات والخزائن وأرصدة التشغيل.')+
   '<section class="surface panelpad erp-report-block"><h2>ملفات Excel</h2><p>الملفات تُقرأ في المتصفح فقط. لا تُرسل للسيرفر ولا تُحفظ بعد إغلاق الصفحة أو تسجيل الخروج.</p>'+
   '<div class="erp-fields"><label class="form">اختار ملفات الفروع (.xlsx)<input id="excel-upload" type="file" accept=".xlsx" multiple '+(busy?'disabled':'')+'></label>'+
   (months.length?'<label class="form">الشهر<select id="excel-month">'+months.map(x=>'<option value="'+e(x)+'" '+(x===month?'selected':'')+'>'+e(x)+'</option>').join('')+'</select></label>':'')+
   (files.length?'<button type="button" class="btn" data-act="excel-reset">مسح الملفات من العرض</button>':'')+'</div>'+
   '<p role="status">'+e(message)+'</p>'+(future?'<p class="muted">استُبعد '+e(n(future))+' سجل بتاريخ بعد اليوم.</p>':'')+'</section>'+
   (rows.length?'<section class="surface panelpad erp-report-block"><h2>ملخص كل فرع</h2><p class="muted">المستحق هو آخر رقم مسجّل في الشهر، وليس مجموع الأيام. التوريد المسجّل هنا لا يضاف إلى الخزينة.</p>'+
   table(['الفرع','المبيعات','التوريدات','آخر مستحق','تاريخ المستحق','أيام الحركة'],rows.map(x=>[x.name,display(x.sales),display(x.deposit),display(x.debt),x.debtDate||'—',n(x.activeDays)]))+'</section>':'');
 }
 async function importFiles(incoming){
  if(busy||!incoming.length)return;
  if(incoming.length>20){message='اختار حتى ٢٠ ملفًا في المرة الواحدة.';refresh();return;}
  const token={};busy=token;message='بنراجع الملفات…';refresh();
  const staged=[],failed=[];
  for(const f of incoming){
   if(busy!==token)return;
   try{staged.push({...await parseBranchWorkbook(f),digest:await fingerprint(f)});}
   catch{failed.push(f.name);}
  }
  if(busy!==token)return;
  const added=addSources(files,staged);files=added.files.slice(0,20);busy=null;
  message='الملفات في العرض: '+n(files.length)+'.'+(added.duplicate?' ملفات مكررة: '+n(added.duplicate)+'.':'')+
   (added.files.length>20?' الحد الأقصى ٢٠ ملفًا.':'')+(failed.length?' تعذر قراءة: '+failed.join('، '):'');
  refresh();
 }
 function change(target){
  if(target.id==='excel-upload'){void importFiles(Array.from(target.files));return true;}
  if(target.id==='excel-month'){month=target.value;refresh();return true;}
  return false;
 }
 return {render,change,reset};
}
