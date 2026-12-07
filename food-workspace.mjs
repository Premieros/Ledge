// The existing Ledge shell and styles, with screens and wording for the food activity.
// No real customer, legacy order, financial, or inventory state is loaded or written.
import {industryLinks,industryPages} from './industry-view.mjs';
import {parseBranchWorkbook} from './branch-xlsx.mjs';
import {outletSnapshots,compareOutlets,dailyForMonth,calendarMonths,fingerprint,addSources} from './branch-batch.mjs';
const root=document.getElementById('app');
document.body.classList.add('food-activity');
const oldSettings=()=>{try{return JSON.parse(localStorage.getItem('ledge-restaurant-v1'))?.settings||{};}catch{return {};}};
function preference(){try{return JSON.parse(localStorage.getItem('ledge-food-appearance'))||{};}catch{return {};}}
const old=oldSettings(),pref={language:'ar',theme:'system',accent:'#f3ab47',...old,...preference()};
let ar=pref.language==='ar',dark=pref.theme==='dark'||(pref.theme==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);
const t=(a,b)=>ar?a:b,e=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function appearance(){
 document.documentElement.lang=ar?'ar':'en';document.documentElement.dir=ar?'rtl':'ltr';
 document.documentElement.dataset.theme=dark?'dark':'light';
 document.documentElement.style.setProperty('--accent',/^#[0-9a-f]{6}$/i.test(pref.accent)?pref.accent:'#f3ab47');
}
const icons={grid:'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z',bag:'M3 8h18l-2 13H5L3 8zm5 0V6a4 4 0 0 1 8 0v2m-7 5h6',receipt:'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6m-6 4h6m-6 4h4',truck:'M2 6h13v11H2z M15 10h4l3 4v3h-7z M5 20h2m11 0h2',cube:'M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10',chart:'M3 20h18M6 16v-4m6 4V6m6 10V9',settings:'M3 6h18M3 12h18M3 18h18M7 4v4m10 2v4M9 16v4'};
const I=name=>name&&icons[name]?'<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+icons[name]+'"/></svg>':'';
const link=(label,dest,style='',icon='')=>'<a class="btn '+style+'" href="#'+e(dest)+'">'+I(icon)+e(label)+'</a>';
const action=(label,act,value='',style='',a='')=>'<button type="button" class="btn '+style+'" data-do="'+e(act)+'" data-value="'+e(value)+'" '+(a?'aria-label="'+e(a)+'"':'')+'>'+e(label)+'</button>';
const intro=(tag,title,sub,actions='')=>'<div class="intro"><div><div class="eyebrow">'+tag+'</div><h1>'+title+'</h1>'+(sub?'<p class="muted">'+sub+'</p>':'')+'</div><div class="row">'+actions+'</div></div>';
const table=(headers,body,title)=>'<div class="tablewrap"><table aria-label="'+title+'" class="responsive-table"><thead><tr>'+headers.map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table></div>';
const cards=(rows,cols=rows.length)=>'<section class="cards" style="--cols:'+cols+'">'+rows.map(([name,value,msg])=>'<article class="card"><label>'+e(name)+'</label><strong>'+e(value)+'</strong><small>'+e(msg)+'</small></article>').join('')+'</section>';
const empty=(s,cols=1)=>'<tr><td class="empty" colspan="'+cols+'">'+s+'</td></tr>';

const sample=()=>'<div class="surface tools industry-note"><strong>'+e(selected?t('الفرع: ','Outlet: ')+selected.name:sources.length?t('ملفات الفروع • ','Branch files • ')+outlets().length:t('مصدر البيانات: Excel الفروع','Source: branch workbooks'))+'</strong><small>'+e(sources.length?t('عرض محلي حسب تواريخ الملفات، بدون ترحيل أو رفع البيانات.','Local workbook data; no posting or uploads.'):t('اختار ملفات الفروع لعرض بياناتها. مفيش إفتراضات لبيانات مش مسجلة.','Choose branch workbooks. Missing data is not invented.'))+'</small></div>';
const workflow=()=>[
 ['overview',t('لوحة الإدارة','Overview'),'grid'],['register',t('بيع التوزيع','Distribution sales'),'bag'],
 ['branch-sales',t('مبيعات الفروع','Branch sales'),'chart'],
 ...industryLinks(ar),
 ['products',t('المخزون','Stock'),'cube'],['stock-transfers',t('تحويلات المخازن','Stock transfers'),'truck'],['cash',t('الخزنة والتحصيل','Treasury & collections'),'receipt']
];
const importKey='ledge-branch-excel-local-v2';
let sources=[];
try{
 const x=JSON.parse(localStorage.getItem(importKey)||localStorage.getItem('ledge-branch-excel-local-v1'));
 sources=x?.version===2&&Array.isArray(x.files)?x.files:x?.version===1&&Array.isArray(x.products)?[x]:[];
}catch{}
let importStatus='',reading=false,branchId='',period=calendarMonths(sources)[0]||'';
let imported=null,selected=null;
const outlets=()=>outletSnapshots(sources);
function choose(){const list=outlets();selected=list.find(x=>x.id===branchId)??(list.length===1?list[0]:null);imported=selected?.latest??null;}
choose();
const listProducts=()=>imported?.products.map(p=>[p.sku,p.category,p.name,p.name,'▣',p.boxes,p.wholesaleBox,p.retailBox,p.wholesaleCarton,p.retailCarton])??[];
const hints=[
 ['factory','تشغيلة وتعبئة وصلاحية','Batches, packaging and shelf dates','cube'],
 ['branches','محافظات ومواقع توزيع','Governorates and distribution sites','grid'],
 ['representatives','خط السير وربط السيارة بالمندوب','Routes and assigned vehicles','receipt'],
 ['fleet','نقل المصنع وتوزيع الفروع','Factory haulage and branch distribution','truck']
];
const legacy={floor:'branches',bookings:'branches',kitchen:'factory',recipes:'factory',materials:'products',purchasing:'stock-transfers',orders:'branch-sales',reports:'branch-sales',shifts:'cash',daily:'cash',settings:'overview'};
let route='overview',query=new URLSearchParams(),unit='carton',channel='wholesale',packing='cards',category='',search='',memo='';
const draft=new Map();
const itemsFor=()=>[...draft].map(([key,qty])=>{const [id,u]=key.split('::');const p=listProducts().find(x=>x[0]===id);return {key,p,unit:u,qty};});
const unitName=u=>u==='carton'?t('كرتونة','carton'):t('علبة','box');
const itemName=p=>t(p[2],p[3]);
const money=cents=>cents==null?'—':new Intl.NumberFormat(ar?'ar-EG':'en-EG',{style:'currency',currency:'EGP',maximumFractionDigits:2}).format(cents/100);
const price=(p,u)=>u==='carton'?(channel==='wholesale'?p[8]:p[9]):(channel==='wholesale'?p[6]:p[7]);
const segmented=(group,items,selected)=>'<div class="seg" role="group" aria-label="'+e(group)+'">'+items.map(([id,name,kind])=>'<button type="button" aria-pressed="'+String(id===selected)+'" data-do="'+kind+'" data-value="'+e(id)+'">'+e(name)+'</button>').join('')+'</div>';
function overview(){
 return intro(t('المصنع والتوزيع','FACTORY & DISTRIBUTION'),t('لوحة الإدارة','Management overview'),t('تشغيل مصنع البسكويت وشبكة البيع في مكان واحد.','The biscuit factory and distribution network in one workspace.'),link(t('أمر بيع توزيعي','Distribution order'),'register','lime','bag'))+sample()+
 '<section class="surface panelpad industry-panel"><h2>'+t('متابعة المبيعات','Sales oversight')+'</h2><p class="muted">'+t('تابع مبيعات الفروع والتحصيل هنا. تحويلات المخازن لها شاشة لوحدها ومش بتتحسب بيع.','Branch sales and collections are separate from stock transfers.')+'</p><div class="row">'+link(t('مبيعات الفروع','Branch sales'),'branch-sales','lime','chart')+link(t('تحويلات المخازن','Stock transfers'),'stock-transfers','','truck')+'</div></section>'+
 '<div class="industry-sites">'+hints.map(([r,arText,enText,icon])=>'<section class="surface panelpad"><h2>'+e(workflow().find(a=>a[0]===r)[1])+'</h2><p class="muted">'+e(t(arText,enText))+'</p>'+link(t('فتح الشاشة','Open screen'),r,'',icon)+'</section>').join('')+'</div>';
}
function register(){
 const products=listProducts();
 const filtered=products.filter(p=>(!category||p[1]===category)&&(!search||p.join(' ').toLowerCase().includes(search.trim().toLowerCase())));
 const channelTabs=segmented(t('قناة البيع','Sales channel'),[['wholesale',t('جملة','Wholesale'),'channel'],['retail',t('تجزئة','Retail'),'channel']],channel);
 const unitTabs=segmented(t('وحدة البيع','Sales unit'),[['carton',t('كرتونة','Carton'),'unit'],['box',t('علبة','Box'),'unit']],unit);
 const displayTabs=segmented(t('عرض الأصناف','Catalog display'),[['cards',t('بطاقات','Cards'),'packing'],['compact',t('مضغوط','Compact'),'packing']],packing);
 const catTabs=segmented(t('التصنيف','Category'),[['',t('الكل','All'),'category'],...[...new Set(products.map(p=>p[1]))].map(c=>[c,c,'category'])],category);
 const rows=itemsFor();
 return intro(t('توزيع المنتجات','FOOD DISTRIBUTION'),t('بيع التوزيع','Distribution sales'),t('اختار الصنف بالكرتونة أو العلبة وراجع أمر البيع قبل التنفيذ.','Build an example order by carton or box.'),link(t('المناديب','Representatives'),'representatives','','receipt')+link(t('مبيعات الفروع','Branch sales'),'branch-sales','','chart'))+sample()+
 '<div class="twocol register-layout"><div class="register-catalog"><div class="register-command surface"><div class="row food-controls">'+channelTabs+unitTabs+'</div><div class="row register-search-row"><input type="search" id="food-search" aria-label="'+t('بحث عن صنف','Find a product')+'" placeholder="'+t('الاسم أو الكود','Name or code')+'" value="'+e(search)+'">'+displayTabs+'</div><div class="row">'+catTabs+'</div></div>'+
 '<div class="product-grid register-menu '+(packing==='compact'?'compact-menu':'')+'">'+filtered.map(p=>'<article class="pos-product-frame"><button type="button" class="product" data-do="add" data-value="'+p[0]+'"><span class="thumb" aria-hidden="true">'+e(p[4])+'</span><span class="pos-product-copy"><strong>'+e(itemName(p))+'</strong><small>'+e(p[0])+' · '+(p[5]!=null?p[5]+' '+t('علبة في الكرتونة','boxes per carton'):t('تعبئة غير مسجلة','Packaging not recorded'))+'</small></span><span class="numeric">'+money(price(p,unit))+'</span><span class="pos-add" aria-hidden="true">+</span></button></article>').join('')+'</div>'+
 (!filtered.length?'<p class="empty">'+t(imported?'مفيش أصناف مطابقة.':sources.length?'اختار الفرع من أعلى الشاشة لعرض أصنافه وأسعاره.':'استورد Excel لعرض الأصناف.','No matching products or workbook not imported.')+'</p>':'')+'</div>'+
 '<section class="surface panelpad ticket" id="food-ticket"><h2>'+t('مسودة أمر بيع','Draft order')+'</h2><small>'+t('الأمر للتجربة فقط ومش بيتسجل.','A preview only. This order is not saved.')+'</small>'+
 (rows.length?rows.map(({key,p,unit,qty})=>'<div class="line food-draft-row"><span><strong>'+e(itemName(p))+'</strong><br><small>'+e(unitName(unit))+'</small></span><div class="row">'+action('−','minus',key,'',t('تقليل الكمية','Decrease quantity'))+'<strong>'+qty+'</strong>'+action('+','plus',key,'',t('زيادة الكمية','Increase quantity'))+'</div><b>'+money(price(p,unit)==null?null:price(p,unit)*qty)+'</b></div>').join(''):'<p class="empty">'+t('اضغط على صنف لإضافته للطلب.','Tap a product to add it to the order.')+'</p>')+
 '<dl class="summary"><dt class="total">'+t('إجمالي المثال','Example total')+'</dt><dd class="total">'+money(!rows.length||rows.some(l=>price(l.p,l.unit)==null)?null:rows.reduce((s,l)=>s+price(l.p,l.unit)*l.qty,0))+'</dd></dl>'+
 (rows.length?'<div class="row">'+action(t('مسح المسودة','Clear draft'),'clear')+'</div>':'')+'</section></div>';
}
const drow=values=>'<tr>'+values.map(x=>'<td>'+e(x??'—')+'</td>').join('')+'</tr>';
function gridReport(name,cols,rows,message){
 return '<section class="surface panelpad industry-panel"><h2>'+e(name)+'</h2>'+table(cols.map(e),rows.map(drow).join('')||empty(e(message),cols.length),e(name))+'</section>';
}
const options=(pairs,current)=>pairs.map(([k,label])=>'<option value="'+e(k)+'" '+(k===current?'selected':'')+'>'+e(label)+'</option>').join('');
function periodControls(){
 const m=calendarMonths(sources);if(!m.length)return '';
 return '<div class="surface tools industry-tools"><label class="form">'+t('شهر التقرير','Report month')+'<select id="workbook-period">'+options(m.map(x=>[x,x]),period)+'</select></label></div>';
}
function branchSales(){
 const all=compareOutlets(sources,period);
 const rows=selected?dailyForMonth(selected.sources,period).map(r=>[r.date,money(r.sales),money(r.deposit),money(r.debt)]):all.map(r=>[r.name,money(r.sales),money(r.deposit),money(r.debt),r.debtDate,r.activeDays]);
 const heads=selected?[t('التاريخ','Date'),t('المبيعات','Sales'),t('توريد المندوبين','Rep remittance'),t('مديونية آخر اليوم','Closing debt')]:[t('الفرع','Outlet'),t('المبيعات في الشهر','Monthly sales'),t('التوريد في الشهر','Monthly remittance'),t('المديونية المسجلة','Recorded debt'),t('تاريخ رصيد المديونية','Debt snapshot date'),t('أيام فيها حركة','Days with activity')];
 return intro(t('الإدارة','MANAGEMENT'),t('مبيعات الفروع','Branch sales'),t('المبيعات والتوريد من ورقة «توريدات». تاريخ المديونية معروض لكل فرع ومش مجموع الأرصدة اليومية.','Sales and remittances from the remittances sheet. Debt is shown with its date, not summed by day.'),link(t('الخزنة والتحصيل','Treasury & collections'),'cash','','receipt'))+sample()+periodControls()+
 gridReport(selected?t('المبيعات والتوريد اليومي','Daily sales and remittance'):t('مقارنة الفروع','Outlet comparison'),heads,rows,t('مفيش سجلات متاحة للفترة دي.','No records available for this period.'));
}
function transfers(){
 const rows=(imported?.transfers||[]).map(x=>[x.date,x.incomingFactory,x.incomingBranches,x.outgoingBranches,x.returnFactory]);
 return intro(t('المخازن','INVENTORY'),t('تحويلات المخازن','Stock transfers'),t('ملخص كميات من «حركة المخزن»، مش فواتير بيع ولا أذون تحويل منفردة.','Warehouse movement summary, not sales or individual transfer documents.'),link(t('المخزون','Stock'),'products','','cube'))+sample()+
 gridReport(t('حركة المخازن اليومية','Daily warehouse movements'),[t('التاريخ','Date'),t('وارد من المصنع','From factory'),t('وارد من فروع','From branches'),t('منصرف للفروع','To branches'),t('مرتجع للمصنع','Returned to factory')],rows,t('لا توجد حركة تحويلات مستوردة للعرض.','No imported transfer movements.'));
}
function stock(){
 const rows=(imported?.counts||[]).map(p=>[p.name,p.book,p.actual,p.delta]);
 return intro(t('المخازن','INVENTORY'),t('الجرد والمخزون','Stock count'),t('عرض الدفتري والفعلي من Excel. لا تُحسب الخانة غير المعدودة على إنها صفر.','Workbook count only. A missing actual count is not a zero.'),link(t('تحويلات المخازن','Stock transfers'),'stock-transfers','','truck'))+sample()+
 gridReport(t('الجرد المسجل','Recorded count'),[t('الصنف','Product'),t('الدفتري','Book stock'),t('الفعلي','Actual count'),t('الفرق','Variance')],rows,t('استورد Excel لعرض الجرد.','Import Excel to see the stock count.'));
}
function cash(){
 const rows=(selected?dailyForMonth(selected.sources,period):[]).filter(x=>x.deposit!=null).map(x=>[x.date,money(x.deposit)]);
 return intro(t('المالية','FINANCE'),t('الخزنة والتحصيل','Treasury & collections'),t('المبلغ اللي المندوب ورّده للفرع منفصل عن المبلغ اللي دفعه العميل.','Representative remittance is distinct from a customer receipt.'),link(t('مبيعات الفروع','Branch sales'),'branch-sales','','chart'))+sample()+
 gridReport(t('توريد الفرع كما هو مسجل','Recorded branch remittance'),[t('التاريخ','Date'),t('توريد المندوبين','Rep remittance')],rows,t('مافيش توريدات مستوردة.','No remittances imported.'));
}
function branchOperations(){
 const reps=imported?.reps||[];
 if(route==='factory')return intro(t('المصنع والتوزيع','FACTORY & DISTRIBUTION'),t('مصنع البسكويت','Biscuit factory'),t('ملف الفرع فيه استقبال مخزون، مش تشغيلات الإنتاج في المصنع.','The branch workbook does not contain actual production batches.'),link(t('وارد المصنع للفرع','Factory receipts'),'stock-transfers','','truck'))+sample();
 if(route==='branches')return intro(t('شبكة التوزيع','DISTRIBUTION'),t('الفروع','Branches'),t('الموقع المعروض من ملف الفرع اللي استوردته.','The outlet is taken from the imported workbook.'),link(t('مناديب الفرع','Branch representatives'),'representatives','','receipt'))+sample()+
 gridReport(t('الفروع المستوردة','Imported outlets'),[t('مصدر الفرع','Outlet source'),t('المناديب المسجلون','Recorded representatives')],outlets().map(x=>[x.name,x.latest.reps.length]),t('استورد ملف الفرع أولًا.','Import a branch workbook first.'));
 if(route==='representatives')return intro(t('شبكة التوزيع','DISTRIBUTION'),t('مناديب البيع','Sales representatives'),t('التعيين كما ورد في ورقة «الفرع».','Assignments from the branch sheet.'),link(t('السيارات','Vehicles'),'fleet','','truck'))+sample()+
 gridReport(t('مناديب الفرع','Outlet representatives'),[t('الرقم','Code'),t('المندوب','Representative'),t('نوع البيع','Channel'),t('السيارة','Vehicle')],reps.map(x=>[x.code,x.name,x.channel,x.vehicle]),t('لا توجد بيانات مناديب مستوردة.','No representatives imported.'));
 return intro(t('شبكة التوزيع','DISTRIBUTION'),t('السيارات','Vehicles'),t('تُعرض السيارات المسندة فعليًا فقط، من غير استنتاج خط سير أو حالة.','Only recorded vehicle assignments are shown; no inferred route or status.'),link(t('المناديب','Representatives'),'representatives','','receipt'))+sample()+
 gridReport(t('السيارات المسندة','Assigned vehicles'),[t('السيارة','Vehicle'),t('المندوب','Representative')],reps.filter(r=>r.vehicle).map(r=>[r.vehicle,r.name]),t('مفيش سيارة مسندة في البيانات المستوردة.','No assigned vehicles in the imported data.'));
}
async function importFiles(list){
 const files=Array.from(list||[]);if(!files.length||reading)return;
 if(files.length>20){importStatus=t('اختار ٢٠ ملف أو أقل في الدفعة.','Choose at most 20 workbooks at a time.');render();return;}
 reading=true;importStatus=t('جاري قراءة ملفات Excel في المتصفح…','Reading Excel workbooks locally…');render();
 const staged=[],errors=[],seen=new Set(sources.flatMap(f=>f.digest?[f.digest]:[]));let already=0;
 try{
  for(const file of files){
   try{
    if(file.size>12e6)throw Error(t('الملف أكبر من الحد المدعوم.','Workbook is too large.'));
    const digest=await fingerprint(file);
    if(seen.has(digest)){already++;continue;}
    const next=await parseBranchWorkbook(file);seen.add(digest);staged.push({...next,digest});
   }catch(err){errors.push(file.name+': '+(err.message||t('تعذر فتح الملف.','Could not open workbook.')));}
  }
  const result=addSources(sources,staged);sources=result.files;choose();draft.clear();category='';search='';
  const m=calendarMonths(sources);if(result.added||!m.includes(period))period=m[0]||'';
  importStatus=t('ملفات جديدة: ','New files: ')+result.added+' · '+t('مكررة: ','Duplicates: ')+(result.duplicate+already);
  if(errors.length)importStatus+=' · '+errors.join(' | ');
  try{localStorage.setItem(importKey,JSON.stringify({version:2,files:sources}));}
  catch{importStatus+=' · '+t('تعذر الحفظ في المتصفح؛ البيانات متاحة حتى إغلاق الصفحة.','Browser storage was unavailable; data is available until this page closes.');}
 }finally{reading=false;render();}
}
function render(inside=false){
 appearance();
 const nav=workflow(),[hash,args]=location.hash.slice(1).split('?');
 if(hash==='main')return;
 route=nav.some(x=>x[0]===hash)?hash:(Object.hasOwn(legacy,hash)?legacy[hash]:'overview');query=new URLSearchParams(args);
 if(hash!==route)history.replaceState(null,'','#'+route);
 document.querySelector('.skip').textContent=t('انتقل إلى المحتوى','Skip to content');
 document.title='Ledge · '+nav.find(x=>x[0]===route)[1];
 const choices=outlets();const branchControl=choices.length>1?'<label class="food-outlet"><span>'+t('الفرع','Outlet')+'</span><select id="workbook-outlet" aria-label="'+t('اختيار الفرع','Choose outlet')+'">'+options([['',t('كل الفروع','All outlets')],...choices.map(x=>[x.id,x.name])],branchId)+'</select></label>':'';
 const mainContent=industryPages.includes(route)?branchOperations():({overview,register,products:stock,cash,'branch-sales':branchSales,'stock-transfers':transfers}[route])();
 if(inside&&document.querySelector('#main'))document.querySelector('#main').innerHTML=mainContent;
 else root.innerHTML='<nav class="rail" aria-label="'+t('القائمة الرئيسية','Main navigation')+'"><a class="mark" href="#overview" aria-label="Ledge">L</a>'+nav.map(([r,name,icon])=>'<a class="navlink '+r+'" href="#'+r+'" '+(r===route?'aria-current="page"':'')+'>'+I(icon)+'<span>'+e(name)+'</span></a>').join('')+'</nav><header class="food-header"><a class="wordmark" href="#overview">Ledge</a><span class="shop"><i class="dot"></i><b>'+t('مصنع البسكويت والتوزيع','Biscuit factory & distribution')+'</b></span><div class="head-actions">'+action(t('استيراد Excel','Import Excel'),'import','','lime')+action(ar?'EN':'العربية','language')+action(dark?'☀':'◐','theme','', '',t('تبديل المظهر','Switch theme'))+link(t('بيع توزيعي','Distribution sale'),'register','lime','bag')+'</div></header><main id="main" tabindex="-1">'+branchControl+mainContent+'</main><input id="branch-excel" type="file" accept=".xlsx" multiple hidden><span id="import-status" class="food-import-status" role="status">'+e(importStatus)+'</span>';
 document.querySelectorAll('.responsive-table').forEach(table=>{
  const heads=[...table.querySelectorAll('th')].map(x=>x.textContent);
  table.querySelectorAll('tbody tr').forEach(tr=>[...tr.cells].forEach((x,i)=>{if(i&&x.colSpan===1)x.dataset.column=heads[i];}));
 });
}
root.addEventListener('click',event=>{
 const b=event.target.closest('[data-do]');if(!b)return;const {do:act,value}=b.dataset;
 if(act==='import'){if(!reading)document.getElementById('branch-excel').click();return;}
 if(act==='language'||act==='theme'){
  if(act==='language')ar=!ar;else dark=!dark;
  try{localStorage.setItem('ledge-food-appearance',JSON.stringify({language:ar?'ar':'en',theme:dark?'dark':'light'}));}catch{}
  render();return;
 }
 if(act==='add'){const key=value+'::'+unit;draft.set(key,Math.min(99,(draft.get(key)||0)+1));}
 else if(act==='plus')draft.set(value,Math.min(99,(draft.get(value)||0)+1));
 else if(act==='minus'){const count=(draft.get(value)||0)-1;if(count>0)draft.set(value,count);else draft.delete(value);}
 else if(act==='clear')draft.clear();
 else if(act==='channel')channel=value;else if(act==='unit')unit=value;else if(act==='packing')packing=value;else if(act==='category')category=value;
 else return;
 render(true);
 const next=[...root.querySelectorAll('[data-do]')].find(x=>x.dataset.do===act&&x.dataset.value===value);next?.focus({preventScroll:true});
});
root.addEventListener('change',event=>{
 if(event.target.id==='branch-excel'){void importFiles(Array.from(event.target.files));return;}
 if(event.target.id==='workbook-outlet'){branchId=event.target.value;choose();draft.clear();search='';category='';render();document.getElementById('workbook-outlet')?.focus();return;}
 if(event.target.id==='workbook-period'){period=event.target.value;render();document.getElementById('workbook-period')?.focus();}
});
root.addEventListener('input',event=>{
 if(event.target.id!=='food-search')return;
 search=event.target.value;const caret=event.target.selectionStart;
 render(true);const next=document.getElementById('food-search');next.focus({preventScroll:true});if(caret!=null)next.setSelectionRange(caret,caret);
});
window.addEventListener('hashchange',()=>{if(location.hash!=='#main'){render();window.scrollTo(0,0);}});
render();
