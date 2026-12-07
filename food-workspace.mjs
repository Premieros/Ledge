// The existing Ledge shell and styles, with screens and wording for the food activity.
// No real customer, legacy order, financial, or inventory state is loaded or written.
import {industryLinks,industryPages,industryScreen} from './industry-view.mjs';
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
const helpers={intro,link,table,cards,empty,e};
const sample=()=>'<div class="surface tools industry-note"><strong>'+e(t('معاينة النشاط الجديد','Activity preview'))+'</strong><small>'+e(t('أمثلة افتراضية فقط. لا تُسجّل فواتير أو تغييرات على المخزون.','Illustrative examples only. No invoices or stock changes are recorded.'))+'</small></div>';
const workflow=()=>[
 ['overview',t('لوحة الإدارة','Overview'),'grid'],['register',t('بيع التوزيع','Distribution sales'),'bag'],
 ['branch-sales',t('مبيعات الفروع','Branch sales'),'chart'],
 ...industryLinks(ar),
 ['products',t('المخزون','Stock'),'cube'],['stock-transfers',t('تحويلات المخازن','Stock transfers'),'truck'],['cash',t('الخزنة والتحصيل','Treasury & collections'),'receipt']
];
const products=[
 ['BS-101','سادة','بسكويت الشاي','Tea biscuits','🍪',24,1800,2200],
 ['BS-102','سادة','بسكويت زبدة','Butter biscuits','🥠',20,2400,2800],
 ['WF-201','ويفر','ويفر كاكاو','Cocoa wafer','🍫',18,2600,3100],
 ['WF-202','ويفر','ويفر فانيليا','Vanilla wafer','🧇',18,2300,2700]
];
const hints=[
 ['factory','تشغيلة وتعبئة وصلاحية','Batches, packaging and shelf dates','cube'],
 ['branches','محافظات ومواقع توزيع','Governorates and distribution sites','grid'],
 ['representatives','خط السير وربط السيارة بالمندوب','Routes and assigned vehicles','receipt'],
 ['fleet','نقل المصنع وتوزيع الفروع','Factory haulage and branch distribution','truck']
];
const legacy={floor:'branches',bookings:'branches',kitchen:'factory',recipes:'factory',materials:'products',purchasing:'stock-transfers',orders:'branch-sales',reports:'branch-sales',shifts:'cash',daily:'cash',settings:'overview'};
let route='overview',query=new URLSearchParams(),unit='carton',channel='wholesale',packing='cards',category='',search='',memo='';
const draft=new Map();
const itemsFor=()=>[...draft].map(([key,qty])=>{const [id,u]=key.split(':');const p=products.find(x=>x[0]===id);return {key,p,unit:u,qty};});
const unitName=u=>u==='carton'?t('كرتونة','carton'):t('علبة','box');
const itemName=p=>t(p[2],p[3]);
const money=cents=>new Intl.NumberFormat(ar?'ar-EG':'en-EG',{style:'currency',currency:'EGP',maximumFractionDigits:2}).format(cents/100);
const price=(p,u)=>((channel==='wholesale'?p[6]:p[7])*(u==='carton'?p[5]:1));
const segmented=(group,items,selected)=>'<div class="seg" role="group" aria-label="'+e(group)+'">'+items.map(([id,name,kind])=>'<button type="button" aria-pressed="'+String(id===selected)+'" data-do="'+kind+'" data-value="'+e(id)+'">'+e(name)+'</button>').join('')+'</div>';
function overview(){
 return intro(t('المصنع والتوزيع','FACTORY & DISTRIBUTION'),t('لوحة الإدارة','Management overview'),t('تشغيل مصنع البسكويت وشبكة البيع في مكان واحد.','The biscuit factory and distribution network in one workspace.'),link(t('أمر بيع توزيعي','Distribution order'),'register','lime','bag'))+sample()+
 '<section class="surface panelpad industry-panel"><h2>'+t('متابعة المبيعات','Sales oversight')+'</h2><p class="muted">'+t('تابع مبيعات الفروع والتحصيل هنا. تحويلات المخازن لها شاشة لوحدها ومش بتتحسب بيع.','Branch sales and collections are separate from stock transfers.')+'</p><div class="row">'+link(t('مبيعات الفروع','Branch sales'),'branch-sales','lime','chart')+link(t('تحويلات المخازن','Stock transfers'),'stock-transfers','','truck')+'</div></section>'+
 '<div class="industry-sites">'+hints.map(([r,arText,enText,icon])=>'<section class="surface panelpad"><h2>'+e(workflow().find(a=>a[0]===r)[1])+'</h2><p class="muted">'+e(t(arText,enText))+'</p>'+link(t('فتح الشاشة','Open screen'),r,'',icon)+'</section>').join('')+'</div>';
}
function register(){
 const filtered=products.filter(p=>(!category||p[1]===category)&&(!search||p.join(' ').toLowerCase().includes(search.trim().toLowerCase())));
 const channelTabs=segmented(t('قناة البيع','Sales channel'),[['wholesale',t('جملة','Wholesale'),'channel'],['retail',t('تجزئة','Retail'),'channel']],channel);
 const unitTabs=segmented(t('وحدة البيع','Sales unit'),[['carton',t('كرتونة','Carton'),'unit'],['box',t('علبة','Box'),'unit']],unit);
 const displayTabs=segmented(t('عرض الأصناف','Catalog display'),[['cards',t('بطاقات','Cards'),'packing'],['compact',t('مضغوط','Compact'),'packing']],packing);
 const catTabs=segmented(t('التصنيف','Category'),[['',t('الكل','All'),'category'],['سادة',t('بسكويت','Biscuits'),'category'],['ويفر',t('ويفر','Wafers'),'category']],category);
 const rows=itemsFor();
 return intro(t('توزيع المنتجات','FOOD DISTRIBUTION'),t('بيع التوزيع','Distribution sales'),t('اختار الصنف بالكرتونة أو العلبة وراجع أمر البيع قبل التنفيذ.','Build an example order by carton or box.'),link(t('المناديب','Representatives'),'representatives','','receipt')+link(t('مبيعات الفروع','Branch sales'),'branch-sales','','chart'))+sample()+
 '<div class="twocol register-layout"><div class="register-catalog"><div class="register-command surface"><div class="row food-controls">'+channelTabs+unitTabs+'</div><div class="row register-search-row"><input type="search" id="food-search" aria-label="'+t('بحث عن صنف','Find a product')+'" placeholder="'+t('الاسم أو الكود','Name or code')+'" value="'+e(search)+'">'+displayTabs+'</div><div class="row">'+catTabs+'</div></div>'+
 '<div class="product-grid register-menu '+(packing==='compact'?'compact-menu':'')+'">'+filtered.map(p=>'<article class="pos-product-frame"><button type="button" class="product" data-do="add" data-value="'+p[0]+'"><span class="thumb" aria-hidden="true">'+e(p[4])+'</span><span class="pos-product-copy"><strong>'+e(itemName(p))+'</strong><small>'+e(p[0])+' · '+p[5]+' '+t('علبة في الكرتونة','boxes per carton')+'</small></span><span class="numeric">'+money(price(p,unit))+'</span><span class="pos-add" aria-hidden="true">+</span></button></article>').join('')+'</div>'+
 (!filtered.length?'<p class="empty">'+t('مفيش أصناف مطابقة.','No matching products.')+'</p>':'')+'</div>'+
 '<section class="surface panelpad ticket" id="food-ticket"><h2>'+t('مسودة أمر بيع','Draft order')+'</h2><small>'+t('الأمر للتجربة فقط ومش بيتسجل.','A preview only. This order is not saved.')+'</small>'+
 (rows.length?rows.map(({key,p,unit,qty})=>'<div class="line food-draft-row"><span><strong>'+e(itemName(p))+'</strong><br><small>'+e(unitName(unit))+'</small></span><div class="row">'+action('−','minus',key,'',t('تقليل الكمية','Decrease quantity'))+'<strong>'+qty+'</strong>'+action('+','plus',key,'',t('زيادة الكمية','Increase quantity'))+'</div><b>'+money(price(p,unit)*qty)+'</b></div>').join(''):'<p class="empty">'+t('اضغط على صنف لإضافته للطلب.','Tap a product to add it to the order.')+'</p>')+
 '<dl class="summary"><dt class="total">'+t('إجمالي المثال','Example total')+'</dt><dd class="total">'+money(rows.reduce((s,l)=>s+price(l.p,l.unit)*l.qty,0))+'</dd></dl>'+
 (rows.length?'<div class="row">'+action(t('مسح المسودة','Clear draft'),'clear')+'</div>':'')+'</section></div>';
}
function branchSales(){
 return intro(t('الإدارة','MANAGEMENT'),t('مبيعات الفروع','Branch sales'),t('عرض مبيعات الفروع والتحصيل بشكل منفصل عن المخزون.','Review branch sales and collections apart from inventory.'),link(t('الفروع','Branches'),'branches','','grid'))+sample()+
 '<section class="surface panelpad"><h2>'+t('صافي البيع والمرتجعات والتحصيل','Net sales, returns and collections')+'</h2><p class="muted">'+t('نسخة العرض مش متصلة بسجل مبيعات الفروع، ومش بتضم مبيعات النشاط القديم.','This preview is not connected to branch sales and does not include sales from the prior activity.')+'</p>'+
 table([t('الفرع','Branch'),t('صافي البيع','Net sales'),t('التحصيل','Collections'),t('المديونية','Receivables')],empty(t('لا توجد بيانات فروع متصلة للعرض.','No connected branch records to show.'),4),t('مبيعات الفروع','Branch sales'))+'</section>';
}
function transfers(){
 return intro(t('المخازن','INVENTORY'),t('تحويلات المخازن','Stock transfers'),t('الشحن والاستلام بين المصنع والفروع مش مبيعات.','Warehouse dispatch and receipt do not count as sales.'),link(t('المصنع','Factory'),'factory','','cube'))+sample()+
 '<section class="surface panelpad"><h2>'+t('أذون الشحن والاستلام','Dispatch and receipt records')+'</h2>'+
 table([t('من موقع','Origin'),t('إلى موقع','Destination'),t('التشغيلة','Batch'),t('الحالة','Status')],empty(t('مافيش سجلات تحويلات متصلة بالمعاينة.','No live transfer records are connected.'),4),t('تحويلات المخازن','Stock transfers'))+'</section>';
}
function stock(){
 const rows=products.map(p=>'<tr><td><strong>'+e(itemName(p))+'</strong></td><td><bdi>'+e(p[0])+'</bdi></td><td>'+p[5]+'</td><td>'+t('غير متصل','Not connected')+'</td></tr>').join('');
 return intro(t('المخازن','INVENTORY'),t('مخزون المنتجات','Product stock'),t('تعريف الصنف والتعبئة منفصل عن رصيده في كل موقع.','Product packaging is separate from stock balances at each site.'),link(t('تحويلات المخازن','Stock transfers'),'stock-transfers','','truck'))+sample()+
 '<section class="surface panelpad">'+table([t('الصنف','Product'),t('الكود','SKU'),t('علبة لكل كرتونة','Boxes per carton'),t('رصيد المواقع','Site balance')],rows,t('مخزون المنتجات','Product stock'))+'</section>';
}
function cash(){
 const steps=[[t('تحصيل العميل','Customer payment'),t('المبلغ اللي دفعه العميل للمندوب.','Amount paid by the customer to the representative.')],
 [t('توريد المندوب للخزنة','Representative deposit'),t('المبلغ اللي استلمته خزنة الفرع من المندوب.','Amount handed over to the branch treasury.')],
 [t('تحويل نقدي للمصنع','Cash sent to factory'),t('منصرف من خزنة الفرع، مش مبيعات ولا تحويل مخزون.','Cash out of the branch treasury, not a sale or stock transfer.')]];
 return intro(t('المالية','FINANCE'),t('الخزنة والتحصيل','Treasury & collections'),t('ثلاث حركات مالية منفصلة، زي دورة الفرع.','Three distinct cash events.'),link(t('مبيعات الفروع','Branch sales'),'branch-sales','','chart'))+sample()+
 '<div class="industry-sites">'+steps.map(([name,body])=>'<section class="surface panelpad"><h2>'+e(name)+'</h2><p class="muted">'+e(body)+'</p></section>').join('')+'</div>'+
 '<section class="surface panelpad"><p class="empty">'+t('مافيش حركات خزنة متصلة بالمعاينة.','No live treasury activity is connected.')+'</p></section>';
}
function render(inside=false){
 appearance();
 const nav=workflow(),[hash,args]=location.hash.slice(1).split('?');
 if(hash==='main')return;
 route=nav.some(x=>x[0]===hash)?hash:(Object.hasOwn(legacy,hash)?legacy[hash]:'overview');query=new URLSearchParams(args);
 if(hash!==route)history.replaceState(null,'','#'+route);
 document.querySelector('.skip').textContent=t('انتقل إلى المحتوى','Skip to content');
 document.title='Ledge · '+nav.find(x=>x[0]===route)[1];
 const mainContent=industryPages.includes(route)?industryScreen(route,query,ar,helpers):({overview,register,products:stock,cash,'branch-sales':branchSales,'stock-transfers':transfers}[route])();
 if(inside&&document.querySelector('#main'))document.querySelector('#main').innerHTML=mainContent;
 else root.innerHTML='<nav class="rail" aria-label="'+t('القائمة الرئيسية','Main navigation')+'"><a class="mark" href="#overview" aria-label="Ledge">L</a>'+nav.map(([r,name,icon])=>'<a class="navlink '+r+'" href="#'+r+'" '+(r===route?'aria-current="page"':'')+'>'+I(icon)+'<span>'+e(name)+'</span></a>').join('')+'</nav><header class="food-header"><a class="wordmark" href="#overview">Ledge</a><span class="shop"><i class="dot"></i><b>'+t('مصنع البسكويت والتوزيع','Biscuit factory & distribution')+'</b></span><div class="head-actions">'+action(ar?'EN':'العربية','language')+action(dark?'☀':'◐','theme','', '',t('تبديل المظهر','Switch theme'))+link(t('بيع توزيعي','Distribution sale'),'register','lime','bag')+'</div></header><main id="main" tabindex="-1">'+mainContent+'</main>';
 document.querySelectorAll('.responsive-table').forEach(table=>{
  const heads=[...table.querySelectorAll('th')].map(x=>x.textContent);
  table.querySelectorAll('tbody tr').forEach(tr=>[...tr.cells].forEach((x,i)=>{if(i&&x.colSpan===1)x.dataset.column=heads[i];}));
 });
}
root.addEventListener('click',event=>{
 const b=event.target.closest('[data-do]');if(!b)return;const {do:act,value}=b.dataset;
 if(act==='language'||act==='theme'){
  if(act==='language')ar=!ar;else dark=!dark;
  try{localStorage.setItem('ledge-food-appearance',JSON.stringify({language:ar?'ar':'en',theme:dark?'dark':'light'}));}catch{}
  render();return;
 }
 if(act==='add'){const key=value+':'+unit;draft.set(key,Math.min(99,(draft.get(key)||0)+1));}
 else if(act==='plus')draft.set(value,Math.min(99,(draft.get(value)||0)+1));
 else if(act==='minus'){const count=(draft.get(value)||0)-1;if(count>0)draft.set(value,count);else draft.delete(value);}
 else if(act==='clear')draft.clear();
 else if(act==='channel')channel=value;else if(act==='unit')unit=value;else if(act==='packing')packing=value;else if(act==='category')category=value;
 else return;
 render(true);
 const next=[...root.querySelectorAll('[data-do]')].find(x=>x.dataset.do===act&&x.dataset.value===value);next?.focus({preventScroll:true});
});
root.addEventListener('input',event=>{
 if(event.target.id!=='food-search')return;
 search=event.target.value;const caret=event.target.selectionStart;
 render(true);const next=document.getElementById('food-search');next.focus({preventScroll:true});if(caret!=null)next.setSelectionRange(caret,caret);
});
window.addEventListener('hashchange',()=>{if(location.hash!=='#main'){render();window.scrollTo(0,0);}});
render();
