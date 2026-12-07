export const sections={'report-sales':'المبيعات','report-stock':'المخازن','report-finance':'المالية'};
export function createReports({api,e,n,money,table,title,select,message,guard,refresh}){
 const state={location:'',from:'',through:'',rep:'',key:'',report:null,error:'',loading:'',posting:false,pending:null,statement:null,statementLoading:false,statementRequest:null};
 let overview=null;
 const labels={opening_stock:'رصيد افتتاحي للمخزن',opening_van:'رصيد افتتاحي للسيارة',transfer_ship:'صرف تحويل',transfer_receive:'استلام تحويل',van_load:'تحميل سيارة',van_return:'رد من سيارة',factory_receive:'استلام سابق من المصنع',remittance:'توريد مندوب',remit:'توريد مندوب',expense:'مصروف'};
 const card=(label,value)=>'<div class="surface panelpad erp-kpi"><small>'+e(label)+'</small><strong>'+e(value)+'</strong></div>';
 const cards=(...entries)=>'<div class="erp-kpis">'+entries.map(x=>card(...x)).join('')+'</div>';
 const block=(name,html,sub='')=>'<section class="surface panelpad erp-report-block"><h2>'+e(name)+'</h2>'+(sub?'<p class="muted">'+e(sub)+'</p>':'')+html+'</section>';
 const noRows='<p class="empty">لا توجد حركة مسجلة في هذا العرض.</p>';
 const paintTable=(cols,rows)=>rows.length?table(cols,rows):noRows;
 const clear=()=>{overview=null;state.key='';state.report=null;state.error='';state.loading='';state.statement=null;state.statementLoading=false;state.statementRequest=null;};
 const reset=()=>{clear();Object.assign(state,{location:'',from:'',through:'',rep:'',pending:null,posting:false});};
 const op=(label,href)=>'<a class="btn" href="#'+href+'">'+e(label)+'</a>';
 const dayText=x=>new Date(x+'T12:00:00Z').toLocaleDateString('ar-EG',{year:'numeric',month:'short',day:'numeric',timeZone:'Africa/Cairo'});
 async function pull(section,key){
  state.loading=key;
  const qs=new URLSearchParams({from:state.from,through:state.through});if(state.location)qs.set('branch',state.location);
  try{
   const report=await api('/api/erp/reports/'+section+'?'+qs);
   if(state.loading===key){state.report=report;state.key=key;}
  }catch(err){if(state.loading===key){state.error=err.message;state.key=key;guard(err);}}
  finally{if(state.loading===key){state.loading='';refresh();}}
 }
 const filters=selected=>'<section class="surface panelpad"><form id="reports-filter" class="erp-fields">'+
   select('نطاق العرض','report-branch',[['*','كل الفروع المتاحة'],...selected.map(b=>[b.id,b.name])],state.location||'*')+
   '<label class="form">من<input name="from" type="date" required value="'+e(state.from)+'"></label>'+
   '<label class="form">إلى<input name="through" type="date" required value="'+e(state.through)+'"></label>'+
   '<button class="btn lime" type="submit">عرض التقرير</button></form></section>';
 function setDefault(ctx){if(!state.through){state.through=ctx.date;state.from=ctx.date.slice(0,8)+'01';}}
 const overviewCards=(key,r)=>{
  const t=r.totals;
  if(key==='sales')return cards(['صافي المبيعات',money(t.salesCents)],['تحصيل العملاء',money(t.collectionsCents)],['عدد الفواتير',n(t.invoiceCount)],['المناديب في التقرير',n(r.representatives.length)]);
  if(key==='stock')return cards(['رصيد المخازن الآن (علبة)',n(t.boxes)],['القيمة المسعّرة بالجملة',money(t.valueCents)],['حمولة السيارات خلال الفترة',n(t.vanLoadedBoxes)],['المخازن في العرض',n(r.branches.length)])+
    (t.missingPriceBoxes?'<p class="muted">القيمة لا تشمل '+e(n(t.missingPriceBoxes))+' علبة بلا سعر جملة مسجّل.</p>':'');
  return cards(['توريدات الخزائن',money(t.inflowCents)],['المصروفات',money(t.expenseCents)],['النقد المسجّل حتى '+dayText(r.fundsThrough),money(t.recordedFundsCents)])+
    '<p class="muted">النقد المسجّل لا يشمل أرصدة بداية الخزائن.</p>';
 };
 function dashboard(ctx,routes,tabs){
  const selected=ctx.reportBranches;
  const shortcuts=Object.entries(tabs).filter(([route])=>routes.includes(route));
  const operations=shortcuts.length?block('شاشات التشغيل','<div class="erp-dashboard-links">'+shortcuts.map(([route,label])=>op(label,route)).join('')+'</div>'):'';
  const intro=title('لوحة التحكم','المصنع والفروع والمناديب والسيارات من مكان واحد، حسب صلاحيات حسابك.');
  if(!selected.length)return intro+operations;
  if(state.location&&!selected.some(x=>x.id===state.location)){state.location='';state.rep='';clear();}
  setDefault(ctx);
  const q=new URLSearchParams({from:state.from,through:state.through});
  if(state.location)q.set('branch',state.location);
  const keys=selected.find(x=>x.id===state.location)?.kind==='factory'||selected.every(x=>x.kind==='factory')?['stock','finance']:['sales','stock','finance'];
  const id=JSON.stringify([q.toString(),selected.map(b=>b.id)]);
  if(overview?.id!==id){
   const snapshot={id,results:new Map()};overview=snapshot;
   for(const key of keys)void api('/api/erp/reports/'+key+'?'+q).then(report=>{
    if(overview===snapshot){snapshot.results.set(key,{report});refresh();}
   }).catch(err=>{
    if(overview!==snapshot)return;
    if(err.status===401){guard(err);return;}
    snapshot.results.set(key,{error:err.message});refresh();
   });
  }
  return intro+filters(selected)+'<div class="erp-dashboard">'+keys.map(key=>{
   const item=overview.results.get(key);
   const detail=op('تفاصيل '+sections['report-'+key],'report-'+key);
   const content=!item?'<p role="status">بنحمّل المؤشرات…</p>':item.error?
    '<p role="status">'+e(item.error)+'</p><button class="btn" type="button" data-act="retry-dashboard">إعادة المحاولة</button>':
    overviewCards(key,item.report);
   return block(sections['report-'+key],content+detail);
  }).join('')+'</div>'+operations+block('بيانات Excel',op('فتح تقارير الفروع من Excel','excel'),'عرض محلي منفصل عن أرقام التشغيل.');
 }
 function render(route,ctx){
  const section=route.slice(7);
  const selected=ctx.reportBranches.filter(b=>section!=='sales'||b.kind!=='factory');
  if(state.location&&!selected.some(x=>x.id===state.location)){state.location='';state.rep='';clear();}
  setDefault(ctx);
  const key=JSON.stringify([section,state.location,state.from,state.through]);
  const subtitle=section==='sales'?'لوحة الإدارة للفروع والمناديب. البيع والتحصيل رقمان منفصلان.':section==='stock'?'أرصدة الأصناف الحالية وحركات المخزون والتحميل الفعلي خلال الفترة.':'خزينة كل فرع، حركة الحسابات، وتوجيه المصاريف وتحليلها.';
  const operational=ctx.role==='manager'?(section==='sales'?op('بيع التوزيع','sales')+op('تحصيل العملاء','collect'):section==='stock'?op('أذون وحركة المخزن','warehouse')+op('أرصدة البداية واعتمادها','opening'):op('توريد الخزينة','treasury')):'';
  const header=title(sections[route],subtitle)+(operational?'<div class="row erp-links">'+operational+'</div>':'')+
   filters(selected);
  if(state.key!==key){if(state.loading!==key)void pull(section,key);return header+'<p class="surface panelpad" role="status">بنحمّل التقرير…</p>';}
  if(state.error)return header+block('تعذر عرض التقرير','<p>'+e(state.error)+'</p>');
  const report=state.report;
  return header+(section==='sales'?sales(report):section==='stock'?stock(report):finance(report,ctx));
 }
 function sales(r){
  const cols=['الفواتير','المبيعات','التحصيل'],values=x=>[n(x.invoiceCount),money(x.salesCents),money(x.collectionsCents)];
  const selected=r.representatives.find(x=>x.branchId+'|'+x.login===state.rep);
  const reps=r.representatives.filter(x=>!selected||x.branchId===selected.branchId&&x.login===selected.login);
  const periods=selected?r.representativeDaily?.filter(x=>x.branchId===selected.branchId&&x.login===selected.login)||[]:r.daily;
  const trend=periods.slice(-14),max=Math.max(1,...trend.map(v=>v.salesCents));
  const chart=trend.some(d=>d.salesCents>0)?'<div class="erp-trend">'+trend.map(d=>'<div><span>'+e(dayText(d.date))+'</span><progress max="'+max+'" value="'+d.salesCents+'" aria-label="'+e(dayText(d.date)+' '+money(d.salesCents))+'"></progress><b>'+e(money(d.salesCents))+'</b></div>').join('')+'</div>':noRows;
  const drill=state.location&&r.representatives.length?select('تقرير المندوب','report-rep',[['*','كل المناديب'],...r.representatives.map(x=>[x.branchId+'|'+x.login,x.label])],state.rep||'*'):'';
  const k=selected||r.totals;
  return cards(['إجمالي المبيعات',money(k.salesCents)],['عدد الفواتير',n(k.invoiceCount)],['تحصيل العملاء',money(k.collectionsCents)])+
    block('إجمالي الفروع',paintTable(['الفرع',...cols],r.branches.map(x=>[x.name,...values(x)])))+
    block('تقرير المناديب',drill+paintTable(['الفرع','المندوب',...cols],reps.map(x=>[x.branchName,x.label,...values(x)])))+
    block(selected?'مبيعات '+selected.label:'اتجاه المبيعات',chart,'آخر ١٤ يومًا معروضًا')+
    block('التقرير اليومي',paintTable(['التاريخ',...cols],periods.map(x=>[dayText(x.date),...values(x)])));
 }
 function stock(r){
  const t=r.totals,price=x=>x.priceStatus==='box'?money(x.wholesaleBoxCents)+' / علبة':x.priceStatus==='carton_equivalent'?money(x.wholesaleCartonCents)+' / كرتونة':'سعر الجملة غير مسجّل';
  return cards(['رصيد المخازن الحالي بالعلبة',n(t.boxes)],['قيمة الأرصدة المسعّرة بالجملة',money(t.valueCents)],['علب بلا سعر جملة',n(t.missingPriceBoxes)],['حمولة السيارات خلال الفترة',n(t.vanLoadedBoxes)])+
   block('أرصدة المخازن حسب الفرع',paintTable(['المخزن','الرصيد الحالي','الكمية بلا سعر','القيمة المسعّرة'],r.branches.map(x=>[x.branchName,n(x.boxes),n(x.missingPriceBoxes),money(x.valueCents)])),'الرصيد لقطة حالية. التاريخ المحدد يخص الحركات والتحميل، مش الرصيد الحالي.')+
   block('رصيد الأصناف وقيمته بالجملة',paintTable(['المخزن','كود الصنف','الصنف','العلب','غير صالح للتحميل','سعر الجملة','القيمة'],r.items.map(x=>[x.branchName,x.sku,x.productName,n(x.boxes),n(x.blockedBoxes),price(x),x.valueCents==null?'غير مسعّر':money(x.valueCents)])))+
   block('حمولة السيارات من مخزن الفرع',paintTable(['الفرع','السيارة','الصنف','تم التحميل','رُدّ للمخزن'],r.vehicleLoads.map(x=>[x.branchName,x.vehicleName,x.productName,n(x.loadedBoxes),n(x.returnedBoxes)])))+
   block('حركة الأصناف خلال الفترة',paintTable(['المخزن','الصنف','التشغيلة','الحركة','العلب','الطرف الآخر','الإذن','التاريخ'],r.movements.map(x=>[x.branchName,x.productName,x.lotCode,labels[x.kind]||x.kind,n(x.signedBoxes),x.counterparty||'—',x.reference||'—',new Date(x.occurredAt).toLocaleString('ar-EG',{timeZone:'Africa/Cairo'})])),r.movementsTruncated?'معروض '+n(r.movements.length)+' من '+n(r.movementCount)+' حركة. ضيّق الفترة أو اختار فرعًا.':'');
 }
 function finance(r,ctx){
  const t=r.totals,accounts=r.accounts;
  const categories=new Map();
  for(const a of r.categories){const key=a.category||'غير مصنّف',c=categories.get(key)||{value:0,count:0};c.value+=a.expenseCents;c.count+=a.expenseCount;categories.set(key,c);}
  const canPost=ctx.branches.some(b=>b.id===state.location&&b.role==='manager');
  const usable=accounts.filter(a=>a.active&&a.branchId===state.location);
  const form=!canPost?'':block('توجيه مصروف من خزينة الفرع',usable.length?'<form id="expense-form" class="erp-fields">'+select('حساب المصروف','expense-account',usable.map(a=>[a.id,a.code+' · '+a.name]))+
    '<label class="form">المبلغ بالجنيه<input name="amount" type="number" min=".01" step=".01" required></label><label class="form">البيان<input name="note" maxlength="240" required></label><button class="btn lime" type="submit" '+(state.posting?'disabled':'')+'>تسجيل المصروف</button></form>':'<p class="empty">لم تُعرّف حسابات مصروفات نشطة لهذا الفرع.</p>','المصروف يُسجّل بتاريخ اليوم على خزينة الفرع.') ;
  return cards(['توريدات الخزينة خلال الفترة',money(t.inflowCents)],['مصروفات الفترة',money(t.expenseCents)],['صافي الفترة',money(t.netCents)],['النقد المسجّل حتى '+dayText(r.fundsThrough),money(t.recordedFundsCents)])+
   block('خزينة كل فرع',paintTable(['الفرع','التوريدات','المصروفات','صافي الفترة','النقد المسجّل'],r.branches.map(x=>[x.name,money(x.inflowCents),money(x.expenseCents),money(x.netCents),money(x.recordedFundsCents)])),'النقد المسجّل = التوريدات المسجّلة ناقص المصروفات المسجّلة. لا يشمل أرصدة البداية.')+form+
   block('تحليل المصروفات حسب التصنيف',paintTable(['التصنيف','عدد الحركات','إجمالي المصروفات'],[...categories].map(([key,x])=>[key,n(x.count),money(x.value)])))+
   block('تحليل كل حساب',paintTable(['الفرع','الرمز','الحساب','التصنيف','عدد الحركات','إجمالي المصروفات'],accounts.map(x=>[x.branchName,x.code,x.name,x.category||'—',n(x.expenseCount),money(x.expenseCents)])))+accountStatement(accounts)+
   block('كشف حركة الخزينة',paintTable(['الفرع','التاريخ','الحركة','الحساب','المبلغ','البيان'],r.movements.map(x=>[x.branchName,dayText(x.date),labels[x.kind]||x.kind,x.accountName||'توريدات المناديب',money(x.amountCents),x.note||x.rep||'—'])),r.truncated?'معروض أحدث '+n(r.movements.length)+' من '+n(r.movementCount)+' حركة.':'');
 }
 function accountStatement(accounts){
  if(!accounts.length)return '';
  const o=state.statement;
  const options=accounts.map(a=>[a.branchId+'|'+a.id,a.branchName+' · '+a.code+' · '+a.name]);
  return block('كشف حساب المصروف','<form id="account-form" class="erp-fields">'+
   select('الحساب','statement-account',options,o?o.branchId+'|'+o.accountId:'')+
   '<button class="btn" name="offset" value="0" type="submit" '+(state.statementLoading?'disabled':'')+'>عرض كشف الحساب</button>'+
   (o?.offset>0?'<button class="btn" name="offset" value="'+Math.max(0,o.offset-100)+'" type="submit">السابق</button>':'')+
   (o?.nextOffset!=null?'<button class="btn" name="offset" value="'+o.nextOffset+'" type="submit">التالي</button>':'')+'</form>'+
   (state.statementLoading?'<p role="status">بنحمّل كشف الحساب…</p>':o?'<p>'+e(o.name)+' · '+n(o.movementCount)+' حركة · '+e(money(o.expenseCents))+'</p>'+
     paintTable(['التاريخ','الحساب وقت التسجيل','التصنيف','المبلغ','البيان'],o.movements.map(x=>[dayText(x.date),x.accountName,x.category,money(x.amountCents),x.note])):''));
 }
 async function loadStatement(selection,offset){
  const [branch,account]=selection.split('|');
  if(state.statement&&(state.statement.accountId!==account||state.statement.branchId!==branch))offset='0';
  const token={};state.statementRequest=token;state.statementLoading=true;refresh();
  try{
   const qs=new URLSearchParams({branch,account,from:state.from,through:state.through,offset});
   const result=await api('/api/erp/reports/account?'+qs);
   if(state.statementRequest===token)state.statement=result;
  }catch(error){if(state.statementRequest===token)guard(error);}
  finally{if(state.statementRequest===token){state.statementLoading=false;refresh();}}
 }
 function change(target){
  if(target.id==='report-rep'){state.rep=target.value==='*'?'':target.value;refresh();return true;}
  return false;
 }
 async function submit(form,ctx,submitter){
  const data=Object.fromEntries(new FormData(form));
  if(form.id==='account-form'){if(!state.statementLoading)await loadStatement(data['statement-account'],submitter?.value||'0');return;}
  if(form.id==='reports-filter'){
   const selected=data['report-branch']==='*'?'':data['report-branch'];
   if(selected!==state.location)state.rep='';
   Object.assign(state,{location:selected,from:data.from,through:data.through});clear();message('');refresh();return;
  }
  if(form.id!=='expense-form'||state.posting||!ctx.branches.some(b=>b.id===state.location&&b.role==='manager'))return;
  const p={branch:state.location,action:'expense',input:{account:data['expense-account'],amountCents:Math.round(Number(data.amount)*100),note:data.note}};
  const string=JSON.stringify(p);
  if(state.pending?.string!==string)state.pending={string,key:crypto.randomUUID()};
  state.posting=true;form.querySelector('button[type=submit]').disabled=true;
  try{await api('/api/erp',{...p,key:state.pending.key});state.pending=null;clear();message('اتسجل المصروف على حسابه في خزينة الفرع.');refresh();}
  catch(error){if(error.status>=400&&error.status<500)state.pending=null;guard(error);}
  finally{state.posting=false;const button=document.querySelector('#expense-form button[type=submit]');if(button)button.disabled=false;}
 }
 return {render,dashboard,change,submit,clear,reset};
}
