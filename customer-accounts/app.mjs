import {customerTypeNames,customerItemSales,summarizeItemSalesRows} from './modules/customer-sales.mjs';
import {empty,today,money,date,nextNumber,customer,invoice,saveCustomer,saveProduct,saveInvoice,voidInvoice,addReceipt,addCheque,chequeAction,chequeStatus,addReturn,returnedQty,movements,invoiceBalance,customerBalance,aging,alerts,summary,invoiceTotals,assertState,saveSettings,datePlus,bulkInvoiceLines,linked,postCustomerPayment,allocateCustomerAdvance,reverseCustomerPayment,customerPaymentStatus,paymentAllocationAt} from './model.mjs';
import {readWorkbook,workbookState,mergeWorkbook} from './workbook.mjs';
import {fullWorkbook,makeWorkbook,restoreWorkbook,reportSheets} from './excel.mjs';
import {createLocalLedgerRepository} from './modules/local-store.mjs';
import {customerAgingReconciliation,customerCreditStatus,saveInvoiceWithCreditLimit,voidInvoiceWithAdjustmentGuard,postCustomerAdjustment,reverseCustomerAdjustment} from './modules/credit.mjs';
import {closedThrough,closedPeriod,closePeriod,assertRoleAllows,auditAction} from './modules/administration.mjs';
import {treasurySources,treasuryReport,createTreasuryAccount,archiveTreasuryAccount,mapTreasurySource,postTreasuryOperation,reconcileTreasuryMovement} from './modules/treasury.mjs';
import {savePaymentPlan,cancelPaymentPlan,paymentPlansReport} from './modules/payment-plans.mjs';
import {workspaceAlerts} from './modules/notifications.mjs';
import {salesCollectionsReport,summarizeSalesCollectionGroups} from './modules/reports.mjs';
import {nav,navGroups} from './modules/navigation.mjs';
const app=document.querySelector('#app'),dlg=document.querySelector('#dialog'),notice=document.querySelector('#notice');
const key='ledge-customer-accounts-v1';
const repository=createLocalLedgerRepository({storage:{getItem:k=>localStorage.getItem(k),setItem:(k,v)=>localStorage.setItem(k,v)},locks:navigator.locks,key});
const read=repository.read;
let db,broken=false;try{db=read()}catch{db=empty();broken=true}
let reportDimension='byCustomer',itemSalesFilters={grain:'day',customerId:'',customerType:'',representativeId:'',productId:''};
let page='dashboard',query='',offset=0,sidebarCompact=false,mobileOpen=false,activeGroup='',renderedPage='',period={from:today().slice(0,7)+'-01',to:today()},statementId='',alertDays=db.settings.alertDays,draft=null,imported=null,toastTimer;
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=x=>new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(x||0)/100)+' ج.م';
const qty=x=>new Intl.NumberFormat('en-US',{maximumFractionDigits:4}).format(Number(x||0));
const status={received:'مستلم',cleared:'محصل',returned:'مرتد',cancelled:'ملغى'};
const $=(s,r=document)=>r.querySelector(s),btn=(label,action,id='',cls='')=>`<button type="button" class="${cls}" data-action="${action}" data-id="${esc(id)}"${buttonDenied(action)?' disabled title="غير متاح لهذا الدور المحلي"':''}>${label}</button>`;
const field=(label,name,value='',type='text',opts='')=>`<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${opts}></label>`;
const select=(label,name,values,current='',opts='')=>`<label>${label}<select name="${name}" ${opts}>${values.map(([v,l])=>`<option value="${esc(v)}" ${String(v)===String(current)?'selected':''}>${esc(l)}</option>`).join('')}</select></label>`;
const optionsCustomer=()=>[['','اختر العميل'],...db.customers.filter(c=>c.active).map(c=>[c.id,c.id+' · '+c.name])];
const optionsInvoice=()=>[['','اختر الفاتورة'],...db.invoices.filter(i=>i.status==='posted').map(i=>[i.id,i.id+' · '+i.customerName+' · '+fmt(invoiceBalance(db,i.id))])];
const customerName=id=>customer(db,id)?.name||id;
const badge=(label,cls='')=>`<span class="badge ${cls}">${esc(label)}</span>`;
const bal=x=>`<span class="money ${x>0?'positive':x<0?'negative':''}">${fmt(x)}</span>`;
const paths={dashboard:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',users:'M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M14 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M20 21v-2a4 4 0 0 0-3-3.9 M16 3a4 4 0 0 1 0 8',box:'M21 8l-9-5-9 5v8l9 5 9-5z M3 8l9 5 9-5 M12 13v8 M7.5 5.5l9 5',filePlus:'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M12 12v6 M9 15h6',archive:'M3 4h18v5H3z M5 9v11h14V9 M10 13h4',wallet:'M4 6h14a2 2 0 0 1 2 2v2 M4 6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16V10H4 M20 10h2v6h-6a3 3 0 0 1 0-6h4',creditCard:'M3 5h18a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z M1 10h22 M5 15h4',undo:'M9 14l-5-5 5-5 M4 9h10a6 6 0 0 1 0 12h-2',list:'M8 6h13 M8 12h13 M8 18h13 M3 6h.01 M3 12h.01 M3 18h.01',clock:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z M12 6v6l4 2',bell:'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9 M10 21h4',book:'M4 19V5a2 2 0 0 1 2-2h14v18H6a2 2 0 0 1-2-2z M4 17h16 M8 7h8 M8 11h8',settings:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l2 2 M17 17l2 2 M19 5l-2 2 M7 17l-2 2',receipt:'M6 3h12v18l-3-2-3 2-3-2-3 2z M9 8h6 M9 12h6 M9 16h4',chart:'M3 3v18h18 M7 16v-5 M12 16V7 M17 16v-8',chevron:'M6 9l6 6 6-6',menu:'M4 6h16 M4 12h16 M4 18h16',collapse:'M9 5l7 7-7 7',close:'M6 6l12 12 M18 6L6 18',upload:'M12 16V4 M7 9l5-5 5 5 M4 16v4h16v-4',plus:'M12 5v14 M5 12h14'};
const icon=n=>`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[n]||paths.list}"/></svg>`;
const groupFor=p=>navGroups.find(g=>g.items.includes(p))?.id||'';
const navLink=(n)=>`<a class="nav-link" href="#${n[0]}" title="${n[1]}" ${page===n[0]?'aria-current="page"':''}><span class="nav-icon">${icon(n[2])}</span><span class="nav-label">${n[1]}</span></a>`;
const navSection=g=>`<section class="nav-group ${activeGroup===g.id?'open':''}"><button type="button" class="nav-toggle" data-action="toggle-group" data-id="${g.id}" title="${g.name}" aria-expanded="${activeGroup===g.id}" aria-controls="nav-${g.id}"><span class="nav-icon">${icon(g.icon)}</span><span class="nav-label">${g.name}</span><span class="nav-chevron">${icon('chevron')}</span></button><div class="nav-children" id="nav-${g.id}" ${activeGroup!==g.id?'hidden':''}>${g.items.map(id=>navLink(nav.find(n=>n[0]===id))).join('')}</div></section>`;
try{sidebarCompact=localStorage.getItem('ledge-customer-sidebar')==='compact'}catch{}

let notificationRows=[],noticeSignature='',notificationTimer,notificationKey='';
function calculateNotifications(){const k=db.revision+'|'+today()+'|'+db.settings.alertDays;if(k!==notificationKey){notificationKey=k;notificationRows=workspaceAlerts(db,today(),db.settings.alertDays).sort((a,b)=>Number(b.state==='returned')-Number(a.state==='returned')||a.due.localeCompare(b.due)||a.id.localeCompare(b.id));} }
const notificationStatus=r=>r.state==='returned'?'شيك مرتد':r.days<0?'متأخر '+(-r.days)+' يوم':r.days===0?'مستحق اليوم':'بعد '+r.days+' يوم';
function notificationList(){
 const rows=notificationRows;
 return `<div class="notification-head"><strong>الإشعارات</strong><span>${rows.length} تنبيه</span></div>${rows.length?`<div class="notification-list">${rows.slice(0,15).map(r=>`<button type="button" class="notification-row" data-action="${r.type==='شيك'?'cheque-detail':r.type==='وعد تحصيل'?'plan-detail':'show-invoice'}" data-id="${esc(r.targetId||r.id)}"><span><b>${esc(customerName(r.customerId))}</b><small>${esc(r.type)} · ${esc(r.id)} · ${esc(notificationStatus(r))}</small></span><strong class="notice-amount">${fmt(r.amount)}</strong></button>`).join('')}</div>`:'<p class="notification-empty">لا توجد تنبيهات مستحقة حاليًا</p>'}${btn('عرض جميع التنبيهات','open-alerts','','primary notification-all')}`;
}
function notificationBell(){
 return `<details class="notification-menu"><summary aria-label="جرس الإشعارات" title="الإشعارات (${notificationRows.length})">${icon('bell')}${notificationRows.length?`<span class="notification-count">${notificationRows.length>99?'99+':notificationRows.length}</span>`:''}</summary><div class="notification-popover">${notificationList()}</div></details>`;
}
function dismissFloating(){clearTimeout(notificationTimer);$('#payment-floating')?.setAttribute('hidden','')}
function checkFloating(){
 const rows=notificationRows,signature=today()+'|'+rows.map(r=>[r.type,r.id,r.state,r.due,r.days<0?'late':r.days===0?'today':'soon'].join(':')).sort().join('|');
 if(signature===noticeSignature)return;
 noticeSignature=signature;
 let last='';try{last=sessionStorage.getItem('ledge-last-notifications')||'';sessionStorage.setItem('ledge-last-notifications',signature)}catch{}
 if(!rows.length){dismissFloating();return}
 if(last===signature)return;
 let el=$('#payment-floating');
 if(!el){el=document.createElement('div');el.id='payment-floating';el.className='payment-floating no-print';el.setAttribute('role','status');document.body.append(el)}
 const urgent=rows.filter(r=>r.days<=0||r.state==='returned').length;
 el.innerHTML=`<div class="floating-top"><span>${icon('bell')} <strong>تنبيهات السداد</strong></span><button type="button" data-action="dismiss-payment-alert" aria-label="إغلاق التنبيه">×</button></div><p>لديك ${rows.length} تنبيه${urgent?'، منها '+urgent+' يحتاج متابعة الآن':''}.</p>${btn('عرض التنبيهات','open-alerts','','primary')}`;
 el.removeAttribute('hidden');clearTimeout(notificationTimer);notificationTimer=setTimeout(dismissFloating,8500);
}
function refreshNotifications(){
 calculateNotifications();
 const menu=$('.notification-menu');
 if(menu){const opened=menu.open;menu.outerHTML=notificationBell();if(opened){const next=$('.notification-menu');if(next)next.open=true}}
 checkFloating();
}

function notify(text,bad=false){clearTimeout(toastTimer);notice.textContent=text;notice.className='show'+(bad?' bad':'');toastTimer=setTimeout(()=>notice.className='',5500)}
let localActor={id:'local-device',role:'owner'};try{const v=JSON.parse(sessionStorage.getItem('ledge-local-operator')||'null');if(v){assertRoleAllows(v,'read');localActor=v}}catch{}
const roleActions={'customer':'catalog.customer.save','product':'catalog.product.save','new-invoice':'sales.create','edit-invoice':'sales.edit','void-invoice':'sales.void','confirm-void':'sales.void','receipt':'payment.post','customer-payment':'payment.post','advance-allocate':'payment.allocate','payment-reverse':'payment.reverse','cheque':'cheque.receive','return':'sales.return','treasury-account':'treasury.account.create','treasury-transfer':'treasury.transfer','treasury-adjust':'treasury.adjust','treasury-map':'treasury.source.map','treasury-match':'treasury.reconcile','treasury-archive':'treasury.account.archive','plan-new':'plan.save','plan-cancel':'plan.cancel','credit-adjust':'credit.adjust','credit-reverse':'credit.adjust','period-close':'period.close','save-settings':'settings.update','open-import':'data.import','confirm-import':'data.import','confirm-restore':'data.import','demo':'data.import'};
function buttonDenied(action){let required=action==='save-invoice'?(draft?.edit?'sales.edit':'sales.create'):roleActions[action];if(!required)return false;try{assertRoleAllows(localActor,required);return false}catch{return true}}
const auditMeta=(action,kind,id,day=today())=>({action,source:{kind,id:String(id),date:day}});
async function mutate(fn,message,meta){
 if(broken){notify('البيانات المحفوظة غير قابلة للقراءة أو نتيجة الحفظ غير مؤكدة. أعد فتح النظام وراجع السجل أو استعد نسخة احتياطية.',true);return false}
 try{
  const actor={...localActor},operationId=crypto.randomUUID();if(meta)assertRoleAllows(actor,meta.action);db=await repository.transact(db.revision,d=>{fn(d);if(meta&&meta.action!=='period.close'&&!meta.restore)auditAction(d,{...meta,id:operationId,actor})});notify(message);return true
 }catch(e){
  if(e.code==='REVISION_CHANGED'&&e.current){db=e.current;render()}
  if(e.code==='STORAGE_OUTCOME_UNCONFIRMED')broken=true;
  notify(e.message||'تعذر الحفظ',true);return false
 }
}
window.addEventListener('storage',e=>{if(e.key===key){try{if(!dlg.open&&page!=='invoice'){db=read();render()}else notify('تغيرت البيانات في نافذة أخرى؛ راجع الحفظ قبل المتابعة.',true)}catch{broken=true}}});
const phoneLayout=()=>matchMedia('(max-width:1023px)').matches;
function syncViewport(){
 const vv=window.visualViewport,root=document.documentElement;
 root.style.setProperty('--overlay-height',Math.round(vv?.height||innerHeight)+'px');
 root.style.setProperty('--overlay-top',Math.round(vv?.offsetTop||0)+'px');
}
function syncScrollLock(){
 document.documentElement.classList.toggle('overlay-scroll-lock',(mobileOpen&&phoneLayout())||dlg.open);
 syncViewport();
}
function setMobileOpen(open){
 mobileOpen=Boolean(open)&&phoneLayout();
 $('#side')?.classList.toggle('open',mobileOpen);
 $('.sidebar-backdrop')?.classList.toggle('visible',mobileOpen);
 $('.mobile-menu')?.setAttribute('aria-expanded',String(mobileOpen));
 syncScrollLock();
}
function focusBarcode(keep=false){
 const b=$('#barcode');if(keep||!phoneLayout())b?.focus({preventScroll:true});
}
function go(p){if(p!==page){if(page==='invoice'&&draft)refresh();page=p;query='';offset=0;activeGroup=groupFor(p)}mobileOpen=false;location.hash=p;render()}
const premierLogo=()=>`<span class="brand-icon"><svg viewBox="0 0 100 100" fill="none" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M20 69V27C20 11.54 32.54 0 48 0H65C80.46 0 93 12.54 93 28V36C93 51.46 80.46 64 65 64H50C44.48 64 40 68.48 40 74V79C40 84.52 35.52 89 30 89C24.48 89 20 84.52 20 79V69ZM40 27V59C43.89 50.46 52.5 45 62 45H65C69.97 45 74 40.97 74 36V28C74 23.03 69.97 19 65 19H48C43.58 19 40 22.58 40 27Z"/><circle cx="84" cy="77" r="9" fill="currentColor" opacity=".85"/></svg></span><span class="brand-name">premier<span>.</span>os</span>`;
function shell(){app.innerHTML=`<div class="shell ${sidebarCompact?'compact':''}"><aside id="side" class="${mobileOpen?'open':''}"><div class="sidebar-mobile-title"><b>حسابات العملاء</b><button type="button" data-action="menu" aria-label="إغلاق القائمة">${icon('close')}</button></div><nav aria-label="أقسام النظام">${navLink(nav[0])}${navGroups.map(navSection).join('')}</nav><div class="side-foot"><button class="sidebar-settings" data-action="navigate" data-id="settings" title="إعدادات النظام" aria-label="إعدادات النظام"><span class="nav-icon">${icon('settings')}</span><span class="nav-label">إعدادات النظام</span></button><div class="local-indicator"><i></i><span class="nav-label">مساحة تشغيل محلية</span></div><button type="button" class="sidebar-collapse" title="${sidebarCompact?'توسيع القائمة':'طي القائمة'}" aria-label="${sidebarCompact?'توسيع القائمة':'طي القائمة'}" data-action="sidebar-collapse"><span class="nav-icon">${icon('collapse')}</span><span class="nav-label">${sidebarCompact?'توسيع القائمة':'طي القائمة'}</span></button></div></aside><button class="sidebar-backdrop ${mobileOpen?'visible':''}" data-action="menu" aria-label="إغلاق القائمة" type="button"></button><div class="workspace"><header class="top"><div class="top-leading"><button class="mobile-menu icon-button" aria-label="القائمة" data-action="menu" aria-expanded="${mobileOpen}">${icon('menu')}</button><a class="brand" href="#dashboard" aria-label="Premier">${premierLogo()}</a></div><h1 class="workspace-title workspace-heading" id="workspace-title">${esc(nav.find(n=>n[0]===page)?.[1]||'لوحة المتابعة')}</h1><div class="top-actions"><span class="status"><i></i> محلي · هذا المتصفح</span>${btn(icon('upload')+'<span>استيراد Excel</span>','open-import')}${notificationBell()}<details class="quick-new"><summary class="primary" aria-label="جديد">${icon('plus')} جديد</summary><div class="quick-popover">${btn('فاتورة مبيعات','new-invoice')}${btn('عميل جديد','customer')}${btn('إيصال قبض','receipt')}${btn('شيك وارد','cheque')}${btn('مرتجع مبيعات','return')}</div></details></div></header><main id="main"></main></div></div>`}
const head=(title,sub,tools='')=>{const h=$('#workspace-title');if(h){const tmp=document.createElement('span');tmp.innerHTML=title;h.textContent=tmp.textContent;h.title=tmp.textContent}return `<p class="sr-only">${sub}</p><div class="heading premier-page-tools"><div class="row">${tools}${btn('استيراد Excel','open-import')}${btn('تصدير الشاشة','export-page')}${btn('طباعة','print-page')}${btn('تنزيل Excel كامل','export-all','','primary')}</div></div>`};
const search=placeholder=>`<div class="filters"><label class="grow">بحث<input id="search" type="search" placeholder="${placeholder}" value="${esc(query)}"></label></div>`;
const match=(...values)=>values.some(v=>String(v??'').toLowerCase().includes(query.trim().toLowerCase()));
const columnStates=new Map(),tableRegistry=new Map();
const cellText=html=>{const t=document.createElement('template');t.innerHTML=String(html);return t.content.textContent.trim()};
const comparable=(a,b)=>{const n=x=>Number(x.replace(/,/g,'').replace(/\s*ج\.م$/,'').trim());const aa=n(a),bb=n(b);return a!==''&&b!==''&&Number.isFinite(aa)&&Number.isFinite(bb)?aa-bb:a.localeCompare(b,'ar',{numeric:true})};
function table(headers,rows,{paginate=true,emptyText='لا توجد بيانات',onFiltered}={}){
 const id=page+':'+headers.join('|'),state=columnStates.get(id)||{filters:{},sort:null};let result=rows.filter(row=>Object.entries(state.filters).every(([col,values])=>values.includes(cellText(row[Number(col)]))));
 if(state.sort){let {col,dir}=state.sort;result=[...result].sort((a,b)=>dir*comparable(cellText(a[col]),cellText(b[col])))}
 tableRegistry.set(id,{headers,rows,result});
 // All screen output uses this exact result, prior to 20-row pagination.
 onFiltered?.(result);
 const visible=paginate?result.slice(offset,offset+20):result;
 const actionable=h=>!['الإجراء','الإجراءات','المصدر','التفاصيل','كشف الحساب','المستند'].includes(h);
 return `<div class="table-wrap"><table><thead><tr>${headers.map((h,i)=>`<th><div class="column-heading"><span>${h}</span>${paginate&&actionable(h)?`<button class="column-filter ${state.filters[i]||state.sort?.col===i?'active':''}" title="فلتر ${esc(h)}" aria-label="فلتر ${esc(h)}" data-action="column-filter" data-table="${esc(id)}" data-id="${i}">${icon('chevron')}</button>`:''}</div></th>`).join('')}</tr></thead><tbody>${visible.length?visible.map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join(''):`<tr><td colspan="${headers.length}" class="empty">${emptyText}</td></tr>`}</tbody></table></div>${paginate?`<div class="table-footer"><span>${result.length?offset+1:0}–${Math.min(offset+20,result.length)} من ${result.length}${Object.keys(state.filters).length?' · فلتر نشط':''}</span><div class="row">${Object.keys(state.filters).length||state.sort?`<button data-action="clear-table-filters" data-id="${esc(id)}">مسح الفلاتر</button>`:''}<button data-action="prev" ${offset===0?'disabled':''}>السابق</button><button data-action="next" ${offset+20>=result.length?'disabled':''}>التالي</button></div></div>`:''}`;
}
let filterMenu=null;
function closeFilter(){document.querySelector('#column-popover')?.remove();filterMenu=null}
function openFilter(anchor,id,col){
 closeFilter();const data=tableRegistry.get(id);if(!data)return;
 const state=columnStates.get(id)||{filters:{},sort:null},values=[...new Set(data.rows.map(r=>cellText(r[col])))].sort(comparable),selected=new Set(state.filters[col]||values);
 const el=document.createElement('div');el.id='column-popover';el.setAttribute('role','dialog');el.setAttribute('aria-label','فلتر '+data.headers[col]);el.className='column-popover';
 el.innerHTML=`<div class="filter-head"><strong>${esc(data.headers[col])}</strong><button data-action="close-column-filter" aria-label="إغلاق الفلتر">×</button></div><div class="filter-sort"><button data-action="sort-column" data-id="1">ترتيب تصاعدي ↑</button><button data-action="sort-column" data-id="-1">ترتيب تنازلي ↓</button></div><input type="search" id="filter-search" placeholder="بحث في القيم" aria-label="بحث في القيم"><div class="filter-values"><label><input type="checkbox" id="filter-all" ${selected.size===values.length?'checked':''}> تحديد الكل</label>${values.map((v,i)=>`<label class="filter-option"><input type="checkbox" data-filter-value="${i}" ${selected.has(v)?'checked':''}> <span>${esc(v||'(فارغ)')}</span></label>`).join('')}</div><div class="row filter-footer"><button class="primary" data-action="apply-column-filter">تطبيق</button><button data-action="reset-column-filter">إزالة الفلتر</button></div>`;
 document.body.append(el);filterMenu={id,col,values,selected,anchor};positionFilter();
 // Do not summon the iPhone keyboard until the operator actually taps search.
 if(!phoneLayout())el.querySelector('input[type=search]').focus({preventScroll:true});
}
function positionFilter(){
 const el=$('#column-popover'),anchor=filterMenu?.anchor;
 if(!el||!anchor?.isConnected)return;
 const vv=window.visualViewport, left=vv?.offsetLeft||0, top=vv?.offsetTop||0, width=vv?.width||innerWidth, height=vv?.height||innerHeight;
 const r=anchor.getBoundingClientRect();
 el.style.maxHeight=Math.max(80,height-16)+'px';
 const w=el.offsetWidth,h=el.offsetHeight;
 el.style.left=Math.max(left+8,Math.min(left+width-w-8,r.right-w))+'px';
 const preferred=r.bottom+h+4<=top+height-8?r.bottom+4:r.top-h-4;
 el.style.top=Math.max(top+8,Math.min(top+height-h-8,preferred))+'px';
}
function changeFilter(mode,dir){if(!filterMenu)return;const {id,col,values,selected}=filterMenu,state=columnStates.get(id)||{filters:{},sort:null};if(mode==='apply'){if(selected.size===values.length)delete state.filters[col];else state.filters[col]=[...selected]}else if(mode==='reset'){delete state.filters[col];if(state.sort?.col===col)state.sort=null}else if(mode==='sort')state.sort={col,dir};columnStates.set(id,state);closeFilter();offset=0;render()}

const card=(title,value,sub='',action='',accent=false)=>{const kind=/مديون|متأخر/.test(title)?'red':/تحصيل/.test(title)?'green':/شيك|مستحق/.test(title)?'gold':accent?'brand':'blue';const symbol=kind==='red'?'clock':kind==='green'?'wallet':kind==='gold'?'creditCard':'chart';return `<div class="card stat-${kind}"><button ${action?`data-action="navigate" data-id="${action}"`:''}><span class="stat-label"><span class="stat-icon">${icon(symbol)}</span><small>${title}</small></span><strong>${value}</strong><em>${sub}</em></button></div>`};
const dateFilters=()=>`<div class="filters"><label>من تاريخ<input id="from" type="date" value="${period.from}"></label><label>إلى تاريخ<input id="to" type="date" value="${period.to}"></label></div>`;
function dashboard(){
 let s=summary(db,period.from,period.to),net=s.sales-s.returns;const months=[];for(let i=5;i>=0;i--){let d=new Date(period.to+'T12:00:00Z');d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()-i);let from=d.toISOString().slice(0,10);d.setUTCMonth(d.getUTCMonth()+1);d.setUTCDate(0);let to=d.toISOString().slice(0,10);if(to>period.to)to=period.to;const a=summary(db,from,to);months.push({label:from.slice(0,7),sales:a.sales-a.returns,collections:a.collections})}
 const max=Math.max(1,...months.flatMap(m=>[m.sales,m.collections]));const chart=k=>months.map(m=>`<div class="bar-row"><span>${m.label}</span><span class="bar-track"><div class="bar-fill ${k==='collections'?'alt':''}" style="width:${Math.max(0,m[k]/max*100)}%"></div></span><b>${fmt(m[k])}</b></div>`).join('');
 return head('لوحة المتابعة','المبيعات والتحصيلات ومديونية العملاء في مكان واحد')+(db.imported||db.customers.length?'':`<div class="hint">ابدأ باستيراد ملف حسابات العملاء الأصلي. تُقرأ البيانات على جهازك دون رفعها إلى أي خادم. ${btn('استيراد الملف','open-import','','primary')} ${btn('بيانات تجريبية فارغة','demo')}</div>`)+dateFilters()+`<div class="cards">${card('إجمالي المبيعات',fmt(s.sales),'خلال الفترة','invoices')}${card('صافي المبيعات',fmt(net),'بعد المرتجعات','invoices',true)}${card('التحصيلات الفعلية',fmt(s.collections),'نقدي / تحويل / شيكات محصلة','receipts')}${card('نسبة التحصيل',net>0?qty(s.collections/net*100)+'%':'—','من صافي المبيعات','receipts')}${card('إجمالي مديونية العملاء',fmt(s.debt),'الأرصدة المدينة فقط','customers',true)}${card('الفواتير غير المسددة',qty(s.open),'فاتورة','aging')}${card('متأخرات السداد',fmt(s.overdue),'حسب الاستحقاق','alerts')}${card('شيكات قيد التحصيل',fmt(s.pending),'لا تخفض المديونية قبل التحصيل','cheques')}${card('أرصدة دائنة للعملاء',fmt(s.credit),'منفصلة عن المديونية','customers')}${card('مرتجعات الفترة',fmt(s.returns),'لا تشمل ارتداد الشيك','returns')}</div><div class="grid2"><section class="panel"><h2>صافي المبيعات · 6 أشهر</h2><div class="bar-chart">${chart('sales')}</div></section><section class="panel"><h2>التحصيلات · 6 أشهر</h2><div class="bar-chart">${chart('collections')}</div></section></div><section class="panel"><h2>أعلى مديونيات العملاء</h2>${table(['العميل','الرصيد','كشف الحساب'],s.balances.filter(c=>c.balance>0).sort((a,b)=>b.balance-a.balance).slice(0,10).map(c=>[esc(c.name),bal(c.balance),btn('كشف الحساب','statement',c.id)]),{paginate:false})}</section>`;
}
function customers(){let rows=db.customers.filter(c=>match(c.name,c.id,c.address,c.channel,c.group,c.phone,customerTypeNames[c.customerType||'unknown'],...(c.representatives||[]).map(r=>r.name)));return head('بيانات العملاء','الأكواد، الأرصدة، نظام البيع وحد الائتمان',btn('＋ عميل','customer','','primary'))+`<div class="panel">${search('اسم، كود، عنوان أو نظام بيع')}${table(['الكود','العميل','العنوان','نظام البيع','نوع العميل','المناديب','حد الائتمان','الرصيد الحالي','الحالة','الإجراء'],rows.map(c=>[esc(c.id),esc(c.name),esc(c.address),esc(c.channel),esc(customerTypeNames[c.customerType||'unknown']),qty(c.representatives?.length||0),fmt(c.limit),bal(customerBalance(db,c.id,today())),badge(c.active?'نشط':'غير نشط'),btn('تعديل','customer',c.id)+' '+btn('كشف','statement',c.id)]))}</div>`}
function products(){return head('الأصناف والأسعار','أدخل الباركود والسعر للظهور تلقائيًا في الفاتورة',btn('＋ صنف','product','','primary'))+`<div class="panel">${search('الباركود أو اسم الصنف')}${table(['الباركود','الصنف','سعر الكرتونة','الحالة','الإجراء'],db.products.filter(p=>match(p.name,p.id)).map(p=>[esc(p.id),esc(p.name),fmt(p.price),badge(p.active?'نشط':'غير نشط'),btn('تعديل','product',p.id)]))}</div>`}
const makeDraft=()=>({id:nextNumber(db,'INV'),customerId:'',representativeId:'',date:today(),due:datePlus(today(),db.settings.dueDays||0),taxRate:db.settings.taxDefault||0,discountRate:db.settings.discountDefault||0,notes:'',lines:[],edit:false});
function invoiceRepresentativeField(){
 const c=customer(db,draft.customerId),old=draft.edit?db.invoices.find(i=>i.id===draft.id):null;
 if(old?.customerId===draft.customerId)return '<label>المندوب المسجل<input value="'+esc(old.representativeName||'غير محدد')+'" readonly></label><input type="hidden" name="representativeId" value="'+esc(old.representativeId||'')+'">';
 if(c?.customerType==='branch')return select('المندوب','representativeId',[['','اختر مندوب الفرع'],...(c.representatives||[]).map(r=>[r.id,r.id+' · '+r.name])],draft.representativeId,'required');
 return '<input type="hidden" name="representativeId" value="">';
}
function invoiceForm(){
 if(!draft)draft=makeDraft();const p=db.products.filter(p=>p.active);let total;try{total=invoiceTotals(draft.lines.map(l=>({...l,discountRate:l.discountRate??draft.discountRate})),draft.taxRate)}catch{total={subtotal:0,discount:0,net:0,tax:0,total:0}}
 return head(draft.edit?'تعديل فاتورة '+esc(draft.id):'فاتورة مبيعات جديدة','الحفظ منفصل عن الطباعة. رقم الفاتورة ثابت عند التعديل.',btn('الأرشيف','navigate','invoices'))+`<section class="panel"><form id="invoice-form"><div class="form">${field('رقم الفاتورة','id',draft.id,'text','required readonly')}${select('العميل','customerId',optionsCustomer(),draft.customerId,'required')}${invoiceRepresentativeField()}${field('تاريخ الفاتورة','date',draft.date,'date','required')}${field('تاريخ الاستحقاق','due',draft.due,'date','required')}${field('خصم عام %','discountRate',draft.discountRate,'number','min="0" max="100" step="0.01"')}${field('ضريبة %','taxRate',draft.taxRate,'number','min="0" max="100" step="0.01"')}</div></form><div class="filters" style="margin-top:18px"><label class="grow">بحث بالباركود أو الاسم (Enter)<input id="barcode" list="product-list" placeholder="امسح الباركود أو اكتب اسم الصنف"><datalist id="product-list">${p.map(x=>`<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</datalist></label>${btn('إضافة صنف','barcode-add','','primary')}${btn('لصق أكواد وكميات','bulk-invoice','','primary')}</div><div class="table-wrap"><table class="line-edit"><thead><tr><th>الصنف</th><th>الكمية</th><th>سعر الوحدة</th><th>خصم %</th><th>الإجمالي</th><th></th></tr></thead><tbody>${draft.lines.length?draft.lines.map((l,i)=>`<tr><td>${esc(l.name)}<div class="muted">${esc(l.productId)}</div></td><td><input aria-label="كمية البند ${i+1}" data-line="${i}" data-field="qty" type="number" min="0.0001" step="0.0001" value="${l.qty}"></td><td><input aria-label="سعر البند ${i+1}" data-line="${i}" data-field="price" type="number" min="0" step="0.01" value="${l.price/100}"></td><td><input aria-label="خصم البند ${i+1}" data-line="${i}" data-field="discountRate" type="number" min="0" max="100" step="0.01" value="${l.discountRate??draft.discountRate}"></td><td class="money">${fmt(total.lines?.[i]?.net||0)}</td><td>${btn('حذف','remove-line',i,'danger')}</td></tr>`).join(''):'<tr><td colspan="6" class="empty">امسح باركود الصنف لتبدأ الفاتورة</td></tr>'}</tbody></table></div><label style="margin-top:14px">ملاحظات وشروط السداد<textarea id="invoice-notes" rows="2">${esc(draft.notes)}</textarea></label><div class="sum">${[['الإجمالي',total.subtotal],['الخصم',total.discount],['قبل الضريبة',total.net],['الضريبة',total.tax],['صافي الفاتورة',total.total]].map(([x,y])=>`<div><small>${x}</small><strong>${fmt(y)}</strong></div>`).join('')}</div><div class="row" style="margin-top:20px;justify-content:flex-end">${btn('مسح المدخلات','clear-draft')}${btn(draft.edit?'حفظ / تحديث':'حفظ الفاتورة','save-invoice','','primary')}</div></section>`
}
function invoices(){return head('أرشيف الفواتير','استدعاء، طباعة، تعديل أو إلغاء وفق الحركات المرتبطة',btn('＋ فاتورة','new-invoice','','primary'))+`<div class="panel">${search('رقم الفاتورة أو العميل')}${table(['الرقم','التاريخ','الاستحقاق','العميل','الصافي','المتبقي','الحالة','الإجراءات'],db.invoices.filter(i=>match(i.id,i.customerName)).sort((a,b)=>b.date.localeCompare(a.date)).map(i=>[esc(i.id),i.date,i.due,esc(i.customerName),fmt(i.total),i.status==='void'?'—':bal(invoiceBalance(db,i.id)),badge(i.status==='void'?'ملغاة':'محفوظة',i.status==='void'?'bad':''),btn('عرض / طباعة','show-invoice',i.id)+(i.status==='posted'?' '+btn('تعديل','edit-invoice',i.id)+' '+btn('إلغاء','void-invoice',i.id,'danger'):'')]))}</div><section class="panel"><h2>سجل النسخ السابقة</h2>${table(['التاريخ','الإجراء','الفاتورة','القيمة','المستند'],db.versions.map((v,i)=>[esc(v.at.slice(0,19).replace('T',' ')),esc(v.action),esc(v.document.id),fmt(v.document.total),btn('عرض النسخة','version',i)]),{paginate:false})}</section>`}
function receipts(){
 const legacy=db.receipts.filter(r=>match(r.id,r.invoiceId,customerName(r.customerId),r.method)).map(r=>[esc(r.id),r.date,esc(r.invoiceId),esc(customerName(r.customerId)),esc(r.method),fmt(r.amount),esc(r.notes),badge('مرحّل'),btn('عرض / طباعة','receipt-detail',r.id)]);
 const multi=(db.customerPayments||[]).filter(p=>match(p.id,customerName(p.customerId),p.method,...p.allocations.map(a=>a.invoiceId),...p.applications.flatMap(e=>e.allocations.map(a=>a.invoiceId)))).map(p=>{const position=paymentAllocationAt(p,'9999-12-31'),reversed=customerPaymentStatus(p)==='reversed';return [esc(p.id),p.date,esc(position.allocations.map(a=>a.invoiceId).join('، ')||'دفعة مقدمة'),esc(customerName(p.customerId)),esc(p.method),fmt(p.amount),esc(p.notes),badge(reversed?'معكوس':position.unapplied?'مقدم '+fmt(position.unapplied):'مرحّل',reversed?'bad':''),btn('عرض / طباعة','payment-detail',p.id)+(!reversed&&position.unapplied>0?' '+btn('تخصيص','advance-allocate',p.id):'')+(!reversed?' '+btn('عكس القبض','payment-reverse',p.id,'danger'):'')]});
 return head('التحصيلات','إيصال واحد لفاتورة أو أكثر، دفعات مقدمة وعكس موثق',btn('＋ إيصال قبض','receipt','','primary')+' '+btn('＋ قبض متعدد / مقدم','customer-payment','','primary'))+`<div class="panel">${search('رقم الإيصال أو الفاتورة أو العميل')}${table(['رقم الإيصال','التاريخ','الفاتورة','العميل','طريقة السداد','المبلغ','ملاحظات','الحالة','الإجراء'],[...legacy,...multi].sort((a,b)=>b[1].localeCompare(a[1])))}</div>`
}
function cheques(){return head('أوراق القبض والشيكات','الاستلام للمتابعة، التحصيل فقط يخفض المديونية، والارتداد حركة مستقلة',btn('＋ شيك وارد','cheque','','primary'))+`<div class="panel">${search('رقم الشيك / إيصال / بنك / عميل')}${table(['الإيصال','الشيك','البنك','العميل','الاستحقاق','القيمة','الحالة','إجراء'],db.cheques.filter(c=>match(c.id,c.number,c.bank,c.invoiceId,customerName(c.customerId))).map(c=>{const st=chequeStatus(c);return [esc(c.id),esc(c.number),esc(c.bank),esc(customerName(c.customerId)),c.due,fmt(c.amount),badge(status[st],st==='returned'?'bad':st==='received'?'warn':''),btn('التفاصيل','cheque-detail',c.id)+(st==='received'||st==='cleared'?' '+btn('إجراء','cheque-action',c.id):'')]}))}</div>`}
function returns(){return head('مرتجعات المبيعات','اعتماد بنود مرتبطة بالفاتورة الأصلية دون تكرار كميات المرتجع',btn('＋ مرتجع','return','','primary'))+`<div class="panel">${search('رقم المرتجع أو الفاتورة أو العميل')}${table(['الرقم','التاريخ','الفاتورة الأصلية','العميل','القيمة','السبب','التفاصيل'],db.returns.filter(r=>match(r.id,r.invoiceId,customerName(r.customerId))).map(r=>[esc(r.id),r.date,esc(r.invoiceId),esc(customerName(r.customerId)),fmt(r.amount),esc(r.notes),btn('عرض','return-detail',r.id)]))}</div>`}
function statement(){const c=customer(db,statementId);let all=c?movements(db,c.id,period.to):[],running=0;let rows=all.map(r=>{running+=r.debit-r.credit;return {...r,balance:running}}).filter(r=>r.date>=period.from);return head('كشف حساب عميل','المدين والدائن وأوراق القبض، بإجمالي منفصل','')+`<section class="panel"><div class="filters">${select('العميل','statement', [['','اختر العميل'],...db.customers.map(x=>[x.id,x.id+' · '+x.name])],statementId,'id="statement-customer"')} ${dateFilters()}</div>${c?`<div class="cards">${card('الرصيد قبل الفترة',fmt(all.filter(r=>r.date<period.from).reduce((n,r)=>n+r.debit-r.credit,0)))}${card('إجمالي المدين',fmt(rows.reduce((n,r)=>n+r.debit,0)))}${card('إجمالي الدائن',fmt(rows.reduce((n,r)=>n+r.credit,0)))}${card('الرصيد الختامي',fmt(customerBalance(db,c.id,period.to)),'','',true)}</div>${table(['التاريخ','المستند','نوع الحركة','مدين','دائن','الرصيد','قيمة ورقة القبض','المصدر'],rows.map(r=>[r.date,esc(r.id),esc(r.type),fmt(r.debit),fmt(r.credit),bal(r.balance),r.face?fmt(r.face):'—',r.reference?btn('الفاتورة','show-invoice',r.reference):'—']))}`:'<div class="empty">اختر عميلًا لعرض الكشف</div>'}</section>`}
function agePage(){const all=aging(db,period.to),rows=all.filter(i=>match(i.id,i.customerName));const open=all.filter(i=>i.open>0),sum=x=>x.reduce((n,i)=>n+i.open,0);return head('أعمار الديون','الفواتير وتخصيص التحصيل والمرتجع حتى التاريخ المحدد','')+`<div class="cards">${card('إجمالي المستحق',fmt(sum(open)),'الفواتير المفتوحة','',true)}${card('غير مستحق',fmt(sum(open.filter(i=>i.late<0))))}${card('مستحق اليوم',fmt(sum(open.filter(i=>i.late===0))))}${card('إجمالي المتأخر',fmt(sum(open.filter(i=>i.late>0))))}${card('1–30 يوم',fmt(sum(open.filter(i=>i.late>0&&i.late<=30))))}${card('31–60 يوم',fmt(sum(open.filter(i=>i.late>30&&i.late<=60))))}${card('61–90 يوم',fmt(sum(open.filter(i=>i.late>60&&i.late<=90))))}${card('أكثر من 90 يوم',fmt(sum(open.filter(i=>i.late>90))))}</div><section class="panel"><div class="panel-heading"><h2>أعمار الديون حسب الفاتورة</h2><div class="filters"><label>حتى تاريخ<input id="to" type="date" value="${period.to}"></label><label class="grow">بحث<input id="search" type="search" placeholder="رقم الفاتورة أو العميل" value="${esc(query)}"></label></div></div>${table(['العميل','الفاتورة','التاريخ','الاستحقاق','قيمة الفاتورة','المتبقي','أيام التأخير','الشريحة','المصدر'],rows.map(i=>[esc(i.customerName),esc(i.id),i.date,i.due,fmt(i.total),bal(i.open),qty(Math.max(0,i.late)),badge(i.open<=0?'مسدد / دائن':i.late<0?'غير مستحق':i.late===0?'اليوم':i.late<=30?'1–30 يوم':i.late<=60?'31–60 يوم':i.late<=90?'61–90 يوم':'أكثر من 90',i.open>0&&i.late>0?'bad':''),btn('فتح','show-invoice',i.id)]))}</section>`}
function alertPage(){const rows=workspaceAlerts(db,period.to,alertDays).filter(x=>match(x.id,x.type,customerName(x.customerId)));return head('خطة الدفعات وتنبيهات السداد','المتأخر، المستحق اليوم، والاستحقاقات القريبة، والشيكات المرتدة','')+`<div class="panel"><div class="filters"><label>حتى تاريخ<input id="to" type="date" value="${period.to}"></label><label>مهلة التنبيه بالأيام<input type="number" min="0" max="365" id="alert-days" value="${alertDays}"></label></div><div class="cards">${card('متأخرة',qty(rows.filter(x=>x.days<0).length))}${card('مستحقة اليوم',qty(rows.filter(x=>x.days===0).length))}${card('قريبة',qty(rows.filter(x=>x.days>0).length))}${card('شيكات مرتدة',qty(rows.filter(x=>x.state==='returned').length))}</div>${search('عميل أو مستند')}${table(['النوع','المستند','العميل','الاستحقاق','المبلغ للمتابعة','التنبيه','الإجراء'],rows.map(r=>[r.type,esc(r.id),esc(customerName(r.customerId)),r.due,fmt(r.amount),badge(r.state==='returned'?'مرتد':r.days<0?'متأخر '+(-r.days)+' يوم':r.days===0?'اليوم':'بعد '+r.days+' يوم',r.days<0||r.state==='returned'?'bad':'warn'),btn('فتح',r.type==='شيك'?'cheque-detail':r.type==='وعد تحصيل'?'plan-detail':'show-invoice',r.targetId||r.id)]))}</div>`}
function movementPage(){const rows=movements(db,null,period.to).filter(r=>r.date>=period.from&&match(r.id,r.type,customerName(r.customerId)));return head('سجل الحركات المجمع','الحركات مشتقة من المستندات الأصلية ولا تُسجّل مرتين','')+`<div class="panel">${dateFilters()}${search('مستند، عميل، حركة')}${table(['التاريخ','المستند','العميل','نوع الحركة','مدين','دائن','ورقة قبض','مرجع'],rows.map(r=>[r.date,esc(r.id),esc(customerName(r.customerId)),esc(r.type),fmt(r.debit),fmt(r.credit),r.face?fmt(r.face):'—',esc(r.reference)]))}</div>`}
function settings(){const x=db.settings;return head('إعدادات النظام','بيانات المنشأة والفواتير والتنبيهات',btn('حفظ الإعدادات','save-settings','','primary'))+`<section class="panel"><div class="panel-heading"><h2>بيانات المنشأة</h2></div><form id="settings-form" class="form settings-form">${field('اسم المنشأة','name',x.name,'text','required maxlength="100"')}${field('الهاتف','phone',x.phone||'','text','maxlength="48"')}${field('العنوان','address',x.address||'','text','maxlength="240"')}${field('السجل التجاري','commercialRegistration',x.commercialRegistration||'','text','maxlength="48"')}${field('الرقم الضريبي','taxRegistration',x.taxRegistration||'','text','maxlength="48"')}${field('العملة','currency','جنيه مصري (EGP)','text','readonly')}<h2 class="span3">إعدادات الفواتير والتنبيهات</h2>${field('ضريبة افتراضية %','taxDefault',x.taxDefault||0,'number','min="0" max="100" step="0.01" required')}${field('خصم افتراضي %','discountDefault',x.discountDefault||0,'number','min="0" max="100" step="0.01" required')}${field('مدة الاستحقاق الافتراضية (يوم)','dueDays',x.dueDays||0,'number','min="0" max="3650" required')}${field('مهلة تنبيه السداد (يوم)','alertDays',x.alertDays??7,'number','min="0" max="365" required')}</form><div class="row" style="margin-top:14px">${btn('حفظ الإعدادات','save-settings','','primary')}</div></section><section class="panel"><h2>بيانات النظام</h2><p class="muted">يمكن تحديث الملف أو تنزيل نسخة كاملة للاحتفاظ بها. لا توجد مزامنة بين أجهزة متعددة في هذه المعاينة.</p>${btn('استيراد وتحديث البيانات','navigate','imports')}${btn('تنزيل Excel كامل','export-all','','primary')} ${btn('تنزيل نسخة JSON','backup')}</section>`}
function importPage(){return head('استيراد وتحديث البيانات','استيراد الشيت الأول أو تحديث نفس السجل من نسخة Excel جديدة')+`<section class="panel"><h2>استيراد أو تحديث ملف Excel</h2><p>اختر ملف XLSM أو XLSX من نفس القالب. تُطابق الأصناف بالكود والعملاء بكود العميل والمستندات بأرقامها المحفوظة. تضاف البيانات الجديدة وتُراجع تغييرات السجلات، ولا تُحذف الحركات القديمة أو تتكرر.</p><div class="hint">إذا اختلفت قيمة مستند مالي محفوظ تُعرض لك المشكلة قبل الحفظ. يتم رفض التحديث المتعارض بالكامل.</div>${btn('اختيار ملف / تحديث البيانات','open-import','','primary')}</section><section class="panel"><h2>النسخ الاحتياطي</h2><p>نزّل Excel كامل بكل الأوراق والسجلات والإعدادات أو نسخة JSON احتياطية. يمكن استعادة النسخة الكاملة في مساحة فارغة. لتحديث البيانات استخدم القالب الأصلي.</p>${btn('تنزيل Excel كامل','export-all','','primary')} ${btn('تنزيل نسخة JSON','backup')} ${btn('استعادة نسخة JSON','restore')}</section><section class="panel"><h2>بيئة العمل</h2><p>البيانات محلية على المتصفح فقط.</p>${btn('بيانات تجريبية','demo')}</section>`}

// Finance is a projection of existing receipts and cleared cheques, never a
// second posting. Unclassified historical transactions are explicit.
const accountKind=k=>k==='cash'?'خزينة':'بنك';
const accountOpts=(kind=null)=>[['','اختر الحساب'],...(db.treasury?.accounts||[]).filter(a=>a.active&&(!kind||a.kind===kind)).map(a=>[a.id,a.name+' · '+accountKind(a.kind)])];
const treasuryLabel={posted:'قبض',reversed:'عكس قبض',cleared:'تحصيل شيك',returned:'ارتداد شيك',adjustment:'تسوية', 'transfer-out':'تحويل صادر','transfer-in':'تحويل وارد'};
const treasuryAccountName=id=>db.treasury?.accounts.find(a=>a.id===id)?.name||'غير مخصص';
const treasuryNewId=prefix=>prefix+'-'+crypto.randomUUID();
const accountPostingField=(kind=null)=>{
 const choices=accountOpts(kind);
 return choices.length>1?select('حساب الحركة','accountId',choices,'','required'):'<p class="hint span3">لا يوجد حساب '+(kind==='bank'?'بنك':'خزينة أو بنك')+' مضبوط؛ ستظهر الحركة ضمن غير المخصص إلى أن يتم تصنيفها.</p>';
};
function mapPostedSource(d,kind,id,accountId){
 if(!accountId)return;
 const source=treasurySources(d).find(x=>x.kind===kind&&x.id===id);
 if(!source)throw Error('تعذر ربط الخزينة بالمستند');
 mapTreasurySource(d,{sourceKey:source.sourceKey,accountId,assignedOn:today(),reason:'تخصيص عند تسجيل الحركة'});
}

function treasuryPage(){
 const r=treasuryReport(db,period.to),rows=r.rows.filter(x=>match(x.sourceId,treasuryAccountName(x.accountId),treasuryLabel[x.type]));
 const bankRows=r.rows.filter(x=>x.accountId&&db.treasury?.accounts.some(a=>a.id===x.accountId&&a.kind==='bank')&&!x.reconciled);
 return head('الخزينة والبنوك','حسابات حركة الأموال والمطابقة البنكية',btn('＋ حساب','treasury-account','','primary')+' '+btn('تحويل','treasury-transfer')+' '+btn('تسوية موثقة','treasury-adjust')+' '+btn('تخصيص حركة','treasury-map')+' '+btn('مطابقة بنك','treasury-match'))+
 `<section class="panel"><div class="filters"><label>حتى تاريخ<input id="to" type="date" value="${period.to}"></label></div><div class="cards">${card('حسابات الخزينة',qty(r.accounts.filter(a=>a.kind==='cash').length))}${card('بنوك',qty(r.accounts.filter(a=>a.kind==='bank').length))}${card('غير مخصص',fmt(r.unassigned.net),qty(r.unassigned.count)+' حركة')}${card('حركات بنكية غير مطابقة',qty(bankRows.length))}</div>${table(['الحساب','النوع','الرصيد الافتتاحي','الوارد','الصادر','الرصيد','غير مطابق','الإجراء'],r.accounts.map(a=>[esc(a.name),accountKind(a.kind),fmt(a.opening),fmt(a.inflow),fmt(a.outflow),bal(a.balance),qty(a.unmatchedCount),a.active?btn('إيقاف','treasury-archive',a.id):badge('موقوف')]))}</section><section class="panel"><h2>الحركات المالية</h2>${search('المستند أو الحساب')}${table(['التاريخ','المصدر','النوع','الحساب','المبلغ','المطابقة'],rows.map(x=>[x.date,esc(x.sourceId),esc(treasuryLabel[x.type]||x.type),esc(treasuryAccountName(x.accountId)),bal(x.amount),x.reconciled?badge('مطابق'):x.accountId?badge('غير مطابق'):'—']))}<p class="hint">الحركات القديمة غير المخصصة لا تدخل في رصيد حساب محدد حتى تصنيفها. استلام الشيك لا يعتبر تحصيلاً.</p></section>`
}
function openTreasuryAccount(){dialog('حساب خزينة / بنك',field('رقم الحساب','id',treasuryNewId('ACC'),'text','required')+field('الاسم','name','','text','required')+select('النوع','kind',[['cash','خزينة'],['bank','بنك']])+field('تاريخ بداية الحساب','openedOn',today(),'date','required')+field('الرصيد الافتتاحي','opening','0','number','step="0.01" required'),'حفظ الحساب',async f=>finish(await mutate(d=>createTreasuryAccount(d,{...f,opening:money(f.opening)}),'تم إنشاء الحساب',auditMeta('treasury.account.create','account',f.id,f.openedOn))))}
function openTreasuryTransfer(){dialog('تحويل بين حسابين',field('رقم الحركة','id',treasuryNewId('TRF'),'text','required')+select('من حساب','fromAccountId',accountOpts(),'','required')+select('إلى حساب','toAccountId',accountOpts(),'','required')+field('التاريخ','date',today(),'date','required')+field('المبلغ','amount','','number','min="0.01" step="0.01" required')+field('البيان','reason','','text','required minlength="3"'),'اعتماد التحويل',async f=>finish(await mutate(d=>postTreasuryOperation(d,{...f,kind:'transfer',amount:money(f.amount)}),'تم تسجيل التحويل',auditMeta('treasury.transfer','transfer',f.id,f.date))))}
function openTreasuryAdjustment(){dialog('تسوية خزينة موثقة',field('رقم الحركة','id',treasuryNewId('TAD'),'text','required')+select('الحساب','accountId',accountOpts(),'','required')+field('التاريخ','date',today(),'date','required')+field('المبلغ (+ زيادة / - نقص)','amount','','number','step="0.01" required')+field('السبب','reason','','text','required minlength="3"')+'<div class="hint span3">لا تغير هذه التسوية مديونية العميل.</div>','اعتماد التسوية',async f=>finish(await mutate(d=>postTreasuryOperation(d,{...f,kind:'adjustment',amount:money(f.amount)}),'تم تسجيل التسوية',auditMeta('treasury.adjust','adjustment',f.id,f.date))))}
function openTreasuryMap(){const assigned=new Set(db.treasury?.sourceLinks.map(x=>x.sourceKey)||[]),sources=treasurySources(db).filter(x=>x.events.length&&!assigned.has(x.sourceKey));dialog('تخصيص حركة لحساب',select('المستند','sourceKey',[['','اختر المستند'],...sources.map(x=>[x.sourceKey,x.id+' · '+fmt(x.amount)+' · '+x.method])],'','required')+select('الحساب','accountId',accountOpts(),'','required')+field('سبب التخصيص','reason','','text','required minlength="3"')+'<div class="hint span3">التخصيص يسري من تاريخ اليوم ولا يعيد كتابة الحركات السابقة.</div>','اعتماد التخصيص',async f=>finish(await mutate(d=>mapTreasurySource(d,{...f,assignedOn:today()}),'تم تخصيص الحركة',auditMeta('treasury.source.map','source',f.sourceKey.slice(0,160)))))}
function openTreasuryMatch(){const entries=treasuryReport(db,today()).rows.filter(x=>x.accountId&&!x.reconciled&&db.treasury?.accounts.some(a=>a.id===x.accountId&&a.kind==='bank'));dialog('مطابقة كشف البنك',select('الحركة','movementId',[['','اختر الحركة'],...entries.map(x=>[x.id,x.sourceId+' · '+fmt(x.amount)+' · '+treasuryAccountName(x.accountId)])],'','required')+field('رقم المطابقة','id',treasuryNewId('REC-B'),'text','required')+field('مرجع البنك','statementId','','text','required')+field('تاريخ كشف البنك','statementDate',today(),'date','required')+field('المبلغ الفعلي (+ / -)','amount','','number','step="0.01" required')+field('البيان','reason','','text','required minlength="3"'),'اعتماد المطابقة',async f=>{const row=entries.find(x=>x.id===f.movementId);if(!row)throw Error('اختر حركة صحيحة');finish(await mutate(d=>reconcileTreasuryMovement(d,{...f,accountId:row.accountId,checkedOn:today(),amount:money(f.amount)}),'تم تسجيل المطابقة دون حركة مالية جديدة',auditMeta('treasury.reconcile','reconciliation',f.id)))})}
function openTreasuryArchive(id){dialog('إيقاف حساب '+esc(treasuryAccountName(id)),'<div class="hint">يبقى سجل الحساب ورصيده محفوظين، ويمنع تخصيص حركة جديدة إليه.</div>','تأكيد الإيقاف',async()=>finish(await mutate(d=>archiveTreasuryAccount(d,id),'تم إيقاف الحساب',auditMeta('treasury.account.archive','account',id))))}

// Promises are an administrative schedule only, not a receipt.
const planStates={planned:'قائمة',cancelled:'ملغاة',settled:'مسددة','promises-covered':'الوعود مغطاة','invoice-unavailable':'الفاتورة غير متاحة','invoice-changed':'الفاتورة تغيرت',overdue:'متأخرة',due:'مستحقة اليوم',upcoming:'قادمة'};
function planPage(){
 const r=paymentPlansReport(db,{asOf:period.to});
 return head('خطط التحصيل','وعود التحصيل والأقساط حسب أرصدة الفواتير الفعلية',btn('＋ خطة تحصيل','plan-new','','primary'))+`<section class="panel"><div class="filters"><label>حتى تاريخ<input id="to" type="date" value="${period.to}"></label></div><div class="cards">${card('مخطط للتحصيل',fmt(r.summary.plannedOutstanding))}${card('غير مخطط',fmt(r.summary.unplannedOutstanding))}${card('متأخر',fmt(r.summary.overdueOutstanding))}${card('مستحق اليوم',fmt(r.summary.dueTodayOutstanding))}</div>${search('العميل أو الفاتورة')}${table(['الخطة','الفاتورة','العميل','المتبقي','الوعود المتبقية','المتأخر','الحالة','الإجراءات'],r.plans.filter(p=>match(p.id,p.invoiceId,p.customerName)).map(p=>[esc(p.id),esc(p.invoiceId),esc(p.customerName),p.invoiceOutstanding===null?'—':fmt(p.invoiceOutstanding),p.plannedOutstanding===null?'—':fmt(p.plannedOutstanding),p.overdueOutstanding===null?'—':fmt(p.overdueOutstanding),badge(planStates[p.status]||p.status,p.status==='overdue'?'bad':''),btn('التفاصيل','plan-detail',p.invoiceId)+(p.state!=='cancelled'?' '+btn('إلغاء الوعد','plan-cancel',p.invoiceId):'')]))}<p class="hint">الوعود لا تسجل قبضًا آليًا. تُغطى فقط بالحركات المالية المسجلة، حسب أقدم استحقاق.</p></section>`
}
function openPlan(){dialog('خطة تحصيل',select('الفاتورة','invoiceId',optionsInvoice(),'','required')+'<label class="span3">الأقساط (تاريخ ثم مبلغ، كل قسط في سطر)<textarea name="installments" rows="7" required placeholder="2026-12-30 1000"></textarea></label>'+field('ملاحظات','notes')+'<div class="hint span3">يمكن لصق عمودين مباشرة من Excel. لا تتجاوز إجمالي المستحق.</div>','اعتماد الخطة',async f=>{const id=treasuryNewId('PLAN'),items=f.installments.trim().split(/\r?\n/).map((line,i)=>{const values=line.trim().split(/\s+/);if(values.length!==2)throw Error('اكتب التاريخ والمبلغ في كل سطر');return {id:id+'-'+(i+1),due:values[0],amount:money(values[1])}});finish(await mutate(d=>savePaymentPlan(d,{id,invoiceId:f.invoiceId,notes:f.notes,installments:items}),'تم تسجيل الخطة دون حركة مالية',auditMeta('plan.save','plan',id)))})}
function openPlanDetail(invoiceId){const p=paymentPlansReport(db,{asOf:period.to}).plans.find(x=>x.invoiceId===invoiceId);if(!p)return;documentPrint('خطة تحصيل '+invoiceId,[['العميل',p.customerName],['الحالة',planStates[p.status]||p.status],...p.installments.map(x=>[x.due,fmt(x.amount)+' / متبقي '+fmt(x.remaining)]),...p.history.map(x=>['إصدار '+x.id,x.createdOn+' · '+(planStates[x.state]||x.state)])])}
function openPlanCancel(invoiceId){dialog('إلغاء خطة التحصيل',field('السبب','notes','','text','required minlength="3"')+'<div class="hint span3">تبقى الفاتورة والحركات السابقة وسجل الوعد دون تغيير.</div>','اعتماد الإلغاء',async f=>finish(await mutate(d=>cancelPaymentPlan(d,{...f,id:treasuryNewId('CPLAN'),invoiceId}),'تم إلغاء الوعد',auditMeta('plan.cancel','invoice',invoiceId))))}

// These roles are local operating preferences only, not authenticated users.
const roleNames={owner:'مالك',manager:'مدير',accountant:'محاسب',operator:'موظف',viewer:'عرض فقط'};
const auditLabels={'catalog.customer.save':'حفظ عميل','catalog.product.save':'حفظ صنف','sales.create':'فاتورة مبيعات','sales.edit':'تعديل فاتورة','sales.void':'إلغاء فاتورة','sales.return':'مرتجع','payment.post':'قبض','payment.allocate':'تخصيص دفعة','payment.reverse':'عكس قبض','cheque.receive':'استلام شيك','cheque.clear':'تحصيل شيك','cheque.return':'ارتداد شيك','cheque.cancel':'إلغاء شيك','treasury.account.create':'إضافة حساب','treasury.account.archive':'إيقاف حساب','treasury.source.map':'تخصيص حساب','treasury.transfer':'تحويل خزينة','treasury.adjust':'تسوية خزينة','treasury.reconcile':'مطابقة بنك','credit.adjust':'تسوية عميل','plan.save':'خطة تحصيل','plan.cancel':'إلغاء خطة','period.close':'إغلاق فترة','settings.update':'تعديل إعدادات','data.import':'استيراد بيانات'};
function administrationPage(){
 const data=db.administration||{closes:[],audit:[]};
 return head('الإدارة والإقفال','سجل تاريخي وتحديد منفذ العمليات محليًا',btn('تحديد المنفذ','local-operator')+' '+btn('إغلاق فترة','period-close','','primary'))+
 `<div class="hint">المنفذ: ${esc(localActor.id)} · ${esc(roleNames[localActor.role])}. هذه صلاحيات تشغيل محلية وليست تسجيل دخول آمنًا متعدد المستخدمين.</div><div class="cards">${card('آخر إقفال',esc(closedThrough(db)||'لا يوجد'))}${card('فترات مغلقة',qty(data.closes.length))}${card('عمليات مسجلة',qty(data.audit.length))}</div><section class="panel"><h2>الفترات المغلقة</h2>${table(['الرقم','حتى تاريخ','المنفذ','المبيعات','التحصيل','صافي المديونية','المصدر'],data.closes.map(c=>[esc(c.id),c.through,esc(c.actor.id),fmt(c.snapshot.totals.sales),fmt(c.snapshot.totals.collections),fmt(c.snapshot.totals.netReceivable),btn('عرض','period-view',c.id)]))}</section><section class="panel"><h2>سجل العمليات</h2>${search('المنفذ أو المستند')}${table(['التاريخ','المنفذ','الدور','العملية','المستند','تاريخ الحركة'],data.audit.filter(a=>match(a.actor.id,a.action,a.source.id)).map(a=>[esc(a.recordedAt.slice(0,19).replace('T',' ')),esc(a.actor.id),esc(roleNames[a.actor.role]),esc(auditLabels[a.action]||a.action),esc(a.source.id),a.source.date]))}</section>`
}
function openLocalOperator(){dialog('تحديد منفذ محلي',field('معرف المنفذ','id',localActor.id,'text','required maxlength="160"')+select('دور التشغيل','role',Object.entries(roleNames),localActor.role)+'<div class="hint span3">هذه هوية محلية قابلة للتغيير على الجهاز. الحسابات الآمنة تأتي بعد قاعدة البيانات.</div>','تعيين المنفذ',async f=>{assertRoleAllows(f,'read');localActor={id:f.id,role:f.role};sessionStorage.setItem('ledge-local-operator',JSON.stringify(localActor));dlg.close();render()})}
function openPeriodClose(){dialog('إغلاق فترة مالية',field('رقم الإغلاق','id',treasuryNewId('CLOSE'),'text','required')+field('الإغلاق حتى','through',today(),'date','required')+'<div class="hint warning span3">يحفظ الإغلاق المستندات والأرصدة والحركات حتى التاريخ المحدد. لا يمكن تعديل الحركات السابقة بعده. التصحيحات في فترة مفتوحة فقط.</div>','اعتماد الإغلاق',async f=>finish(await mutate(d=>closePeriod(d,{...f,actor:localActor,operationId:crypto.randomUUID()}),'تم إغلاق الفترة',auditMeta('period.close','period',f.id,f.through))))}
function openPeriodView(id){const c=closedPeriod(db,id);if(!c)return;documentPrint('إغلاق '+id,[['حتى تاريخ',c.through],['المنفذ',c.actor.id],['المبيعات',fmt(c.snapshot.totals.sales)],['التحصيلات',fmt(c.snapshot.totals.collections)],['مدين',fmt(c.snapshot.totals.debits)],['دائن',fmt(c.snapshot.totals.credits)],['صافي المديونية',fmt(c.snapshot.totals.netReceivable)]])}
function creditPage(){
 const rows=db.customers.filter(c=>match(c.id,c.name)).map(c=>({c,a:customerAgingReconciliation(db,c.id,period.to),status:customerCreditStatus(db,c.id,period.to)}));
 return head('الائتمان ومطابقة الأعمار','أرصدة الفواتير والدفعات المقدمة والافتتاحي والتسويات',btn('＋ تسوية عميل','credit-adjust','','primary'))+`<section class="panel"><div class="filters"><label>حتى تاريخ<input id="to" type="date" value="${period.to}"></label></div>${search('العميل')}${table(['العميل','الفواتير المفتوحة','رصيد افتتاحي','دفعات غير مخصصة','رصيد دائن للفواتير','تسويات','رصيد العميل','حد الائتمان','المطابقة'],rows.map(({c,a,status})=>[esc(c.name),fmt(a.openInvoices),bal(a.opening),bal(a.unallocatedPayments),fmt(a.invoiceCredits),bal(a.unallocatedAdjustments),bal(a.total),status.configured?badge(fmt(status.limit),status.overLimit?'bad':''):'غير محدد',badge(a.reconciled?'مطابق':'تحتاج مراجعة',a.reconciled?'':'bad')]))}</section><section class="panel"><h2>التسويات الموثقة</h2>${table(['المستند','تاريخ','العميل','مدين','دائن','المرجع','الإجراء'],db.adjustments.map(a=>[esc(a.id),a.date,esc(customerName(a.customerId)),fmt(a.debit),fmt(a.credit),esc(a.reference||''),a.kind==='documented-adjustment-v1'&&!a.reverses&&!db.adjustments.some(x=>x.reverses===a.id)?btn('عكس التسوية','credit-reverse',a.id,'danger'):'']))}</section>`
}
function openCreditAdjustment(){dialog('تسوية رصيد عميل',select('العميل','customerId',optionsCustomer(),'','required')+select('الفاتورة (اختياري)','invoiceId',optionsInvoice())+field('رقم التسوية','id',treasuryNewId('ADJ'),'text','required')+field('التاريخ','date',today(),'date','required')+select('النوع','direction',[['debit','زيادة المديونية'],['credit','خفض المديونية']])+field('المبلغ','amount','','number','min="0.01" step="0.01" required')+field('سبب التسوية','reason','','text','required')+field('مرجع الإثبات','evidenceRef','','text','required'),'اعتماد التسوية',async f=>finish(await mutate(d=>postCustomerAdjustment(d,{...f,debit:f.direction==='debit'?money(f.amount):0,credit:f.direction==='credit'?money(f.amount):0}),'تم تسجيل تسوية العميل',auditMeta('credit.adjust','adjustment',f.id,f.date))))}
function openCreditReverse(id){dialog('عكس تسوية '+esc(id),field('رقم العكس','id',treasuryNewId('ADJ-R'),'text','required')+field('التاريخ','date',today(),'date','required')+field('السبب','reason','','text','required'),'اعتماد العكس',async f=>finish(await mutate(d=>reverseCustomerAdjustment(d,id,f),'تم عكس التسوية',auditMeta('credit.adjust','adjustment-reversal',f.id,f.date))))}
function reportsPage(){
 const report=salesCollectionsReport(db,period);
 const dimensions=[['byCustomer','حسب العميل'],['byItem','حسب الصنف'],['byRepresentative','حسب المندوب'],['byDate','حسب اليوم']];
 const groups=report[reportDimension].filter(g=>match(g.id,g.name));
 const headers=['البيان','عدد الفواتير','المبيعات','المرتجعات','صافي المبيعات','التحصيلات الفعلية','عكس التحصيل','صافي التحصيلات'];
 const rendered=groups.map(g=>[esc(g.name),qty(g.invoiceCount),fmt(g.sales),fmt(g.returns),fmt(g.netSales),fmt(g.directCollections+g.chequeCollections),fmt(g.receiptReversals+g.chequeReversals),fmt(g.netCollections)]);
 const byRow=new Map(rendered.map((r,i)=>[r,groups[i]]));let r;
 const detail=table(headers,rendered,{onFiltered:result=>{r=summarizeSalesCollectionGroups(result.map(row=>byRow.get(row)))}});

 return head('تقارير المبيعات والتحصيل','التقارير من المستندات المرحلة وتواريخ الحركة')+`<div class="cards">${card('إجمالي المبيعات',fmt(r.sales))}${card('المرتجعات',fmt(r.returns))}${card('صافي المبيعات',fmt(r.netSales))}${card('صافي التحصيلات',fmt(r.netCollections))}</div><section class="panel">${dateFilters()}<div class="filters"><label>التقرير<select id="report-dimension">${dimensions.map(([v,l])=>`<option value="${v}" ${v===reportDimension?'selected':''}>${l}</option>`).join('')}</select></label><label class="grow">بحث<input id="search" type="search" value="${esc(query)}" placeholder="الاسم أو الكود"></label></div>${detail}<p class="hint">المؤشرات تشمل كل النتائج المطابقة للفلاتر والبحث، بما فيها الصفحات التالية. التحصيل غير موزع على الأصناف ما لم يوجد تخصيص مثبت لكل بند. يظهر المندوب غير المحدد دون تخمين. عدد الفواتير حسب الصنف غير قابل للجمع.</p></section>`
}
function customerItemSalesPage(){
 const f=itemSalesFilters,c=customer(db,f.customerId),res=customerItemSales(db,{...period,...f});
 const reps=c?(c.representatives||[]):[];
 // Include historical representatives and products even after master data changes.
 const repOptions=new Map(reps.map(r=>[r.id,r.name]));
 for(const i of db.invoices)if(f.customerId&&i.customerId===f.customerId&&i.representativeId)repOptions.set(i.representativeId,i.representativeName||i.representativeId);
 const productOptions=new Map(db.products.map(p=>[p.id,p.name]));for(const i of db.invoices)for(const l of i.lines)if(!productOptions.has(l.productId))productOptions.set(l.productId,l.name);
 const filter=(label,name,values)=>select(label,name,values,f[name],`data-item-sales-filter="${name}"`);
 const rows=res.rows.filter(r=>match(r.customerId,r.customerName,r.productId,r.productName,r.representativeId,r.representativeName,r.period,customerTypeNames[r.customerType]));
 const headers=['الفترة','كود العميل','العميل','نوع العميل','كود المندوب','المندوب','باركود','الصنف','كمية البيع','كمية المرتجع','صافي الكمية','المبيعات','المرتجعات','صافي المبيعات'];
 const rendered=rows.map(r=>[r.period,esc(r.customerId),esc(r.customerName),esc(customerTypeNames[r.customerType]),esc(r.representativeId||'—'),esc(r.representativeName||'—'),esc(r.productId),esc(r.productName),qty(r.soldQuantity),qty(r.returnedQuantity),qty(r.netQuantity),fmt(r.sales),fmt(r.returns),fmt(r.netSales)]);
 const byRow=new Map(rendered.map((r,i)=>[r,rows[i]]));let totals;
 const detail=table(headers,rendered,{onFiltered:result=>{totals=summarizeItemSalesRows(result.map(row=>byRow.get(row)))}});

 return head('مبيعات أصناف العملاء','تفصيل يومي أو شهري، حسب العميل والمندوب والصنف')+`<div class="cards">${card('إجمالي المبيعات',fmt(totals.sales))}${card('المرتجعات',fmt(totals.returns))}${card('صافي المبيعات',fmt(totals.netSales))}</div><section class="panel">${dateFilters()}<div class="filters">${filter('الفترة','grain',[['day','يومي'],['month','شهري']])}${filter('نوع العميل','customerType',[['','الكل'],...Object.entries(customerTypeNames)])}${filter('العميل','customerId',[['','كل العملاء'],...db.customers.map(c=>[c.id,c.id+' · '+c.name])])}${filter('المندوب','representativeId',[['',f.customerId?'كل المناديب':'اختر العميل أولًا'],...[...repOptions].map(([id,name])=>[id,id+' · '+name])])}${filter('الصنف','productId',[['','كل الأصناف'],...[...productOptions].map(([id,name])=>[id,id+' · '+name])])}</div>${search('عميل أو صنف أو مندوب')}${detail}<p class="hint">المؤشرات تشمل كل النتائج المطابقة للفلاتر والبحث، بما فيها الصفحات التالية. المرتجع يُحسب في تاريخ المرتجع، والمندوب ونوع العميل من الفاتورة الأصلية. البيانات القديمة غير المصنفة تظل غير محددة.</p></section>`;
}
const views={dashboard,customers,products,invoice:invoiceForm,invoices,receipts,cheques,returns,statement,aging:agePage,alerts:alertPage,movements:movementPage,reports:reportsPage,'customer-item-sales':customerItemSalesPage,treasury:treasuryPage,plans:planPage,credit:creditPage,administration:administrationPage,settings,imports:importPage};
function render(){
 const same=renderedPage===page, y=scrollY, sideTop=$('#side nav')?.scrollTop||0;
 const tableOffsets=same?[...document.querySelectorAll('#main .table-wrap')].map(el=>el.scrollLeft):[];
 closeFilter();tableRegistry.clear();calculateNotifications();shell();
 $('#main').innerHTML=(broken?'<div class="error">تعذرت قراءة التخزين المحلي. ملفك الأصلي لم يتغير.</div>':'')+(views[page]||dashboard)();
 syncScrollLock();
 if(mobileOpen&&$('#side nav'))$('#side nav').scrollTop=sideTop;
 if(same)document.querySelectorAll('#main .table-wrap').forEach((el,i)=>{if(i<tableOffsets.length)el.scrollLeft=tableOffsets[i]});
 window.scrollTo({top:same?y:0,behavior:'instant'});
 renderedPage=page;document.title=nav.find(n=>n[0]===page)?.[1]+' · Ledge';checkFloating()
}
function refresh(){if(page==='invoice'){const f=$('#invoice-form');if(f){for(const n of ['customerId','representativeId','date','due','taxRate','discountRate'])draft[n]=['taxRate','discountRate'].includes(n)?Number(f.elements[n].value):f.elements[n].value;draft.notes=$('#invoice-notes').value}}}
function dialog(title,html,submit='حفظ',handler=null){dlg.innerHTML=`<header><h2>${title}</h2><button type="button" data-action="close-dialog" aria-label="إغلاق">×</button></header><section>${handler?`<form id="dialog-form" class="form">${html}</form>`:html}</section><footer>${handler?btn(submit,'dialog-submit','','primary'):''}${btn('إغلاق','close-dialog')}</footer>`;dlg.dataset.handler='';dlg._handler=handler;if(!dlg.open)dlg.showModal();dlg.querySelector(':scope > section').scrollTop=0;syncScrollLock()}
const formData=()=>Object.fromEntries(new FormData($('#dialog-form',dlg)));
let dialogPending=false;
function showPending(button){
 if(!button)return ()=>{};
 const disabled=button.disabled, priorBusy=button.getAttribute('aria-busy');
 button.disabled=true;button.setAttribute('aria-busy','true');
 return ()=>{button.disabled=disabled;if(priorBusy===null)button.removeAttribute('aria-busy');else button.setAttribute('aria-busy',priorBusy)};
}
async function withDialogPending(button,handler){
 if(dialogPending||!dlg.open)return;
 dialogPending=true;
 const restore=showPending(button);
 const closers=[...dlg.querySelectorAll('[data-action="close-dialog"]')].map(b=>[b,b.disabled]);
 closers.forEach(([b])=>b.disabled=true);
 dlg.setAttribute('aria-busy','true');
 try{await handler()}finally{dialogPending=false;restore();closers.forEach(([b,disabled])=>b.disabled=disabled);dlg.removeAttribute('aria-busy')}
}
async function submitDialog(){
 const f=$('#dialog-form',dlg);
 if(dialogPending||!f?.reportValidity())return;
 const values=formData(),handler=dlg._handler;
 try{await withDialogPending($('[data-action="dialog-submit"]',dlg),()=>handler(values))}catch(e){notify(e.message,true)}
}
function printInvoice(i,version=false){dialog('فاتورة '+esc(i.id),`<div class="invoice-print"><div class="row"><h1>${esc(db.settings.name)} | فاتورة مبيعات</h1><strong>${esc(i.id)}</strong></div><p>${esc(db.settings.address||"")}${db.settings.phone?" · "+esc(db.settings.phone):""}${db.settings.taxRegistration?" · ضريبي: "+esc(db.settings.taxRegistration):""}${db.settings.commercialRegistration?" · تجاري: "+esc(db.settings.commercialRegistration):""}</p><div class="row"><p>العميل: ${esc(i.customerName)}</p>${i.customerType?`<p>نوع العميل: ${esc(customerTypeNames[i.customerType])}</p>`:''}${i.representativeName?`<p>المندوب: ${esc(i.representativeName)}</p>`:''}<p>التاريخ: ${i.date}</p><p>الاستحقاق: ${i.due}</p></div>${i.status==='void'||version?'<div class="hint warning">نسخة تاريخية / ملغاة</div>':''}<table><thead><tr><th>الباركود</th><th>الصنف</th><th>الكمية</th><th>السعر</th><th>الخصم</th><th>الإجمالي</th></tr></thead><tbody>${i.lines.map(l=>`<tr><td>${esc(l.productId)}</td><td>${esc(l.name)}</td><td>${qty(l.qty)}</td><td>${fmt(l.price)}</td><td>${fmt(l.discount)}</td><td>${fmt(l.net)}</td></tr>`).join('')}</tbody></table><div class="sum"><div><small>قبل الضريبة</small><strong>${fmt(i.net)}</strong></div><div><small>الضريبة</small><strong>${fmt(i.tax)}</strong></div><div><small>الصافي</small><strong>${fmt(i.total)}</strong></div></div><p>${esc(i.notes)}</p></div><div class="row no-print">${btn('طباعة A4','print','','primary')}</div>`)}
function finish(ok){if(ok){dlg.close();render()}}
function openCustomer(id){let c=customer(db,id)||{};dialog(id?'تعديل العميل':'عميل جديد',field('كود العميل','id',c.id,'text',id?'readonly required':'required')+field('الاسم','name',c.name,'text','required')+field('الهاتف','phone',c.phone)+field('العنوان','address',c.address)+field('حد الائتمان','limit',(c.limit||0)/100,'number','min="0" step="0.01"')+field('الرصيد الافتتاحي','opening',(c.opening||0)/100,'number','step="0.01"')+field('تاريخ بدء التعامل','start',c.start||today(),'date','required') +select('نوع العميل','customerType',Object.entries(customerTypeNames),c.customerType||'unknown')+`<label class="span3">مناديب الفرع (كود ثم اسم في كل سطر)<textarea name="representativeRows" rows="4" placeholder="R01&#9;اسم المندوب">${esc((c.representatives||[]).map(r=>r.id+'\t'+r.name).join('\n'))}</textarea><small>الصق عمودين من Excel. للوكيل المباشر اتركها فارغة.</small></label>`+field('نظام البيع','channel',c.channel)+field('فرعي 1','group',c.group)+field('فرعي 2','group2',c.group2)+select('الحالة','active',[['yes','نشط'],['no','غير نشط']],c.active===false?'no':'yes')+field('ملاحظات','notes',c.notes),'حفظ',async f=>finish(await mutate(d=>saveCustomer(d,{...f,representatives:f.representativeRows.split(/\r?\n/).filter(r=>r.trim()).map(r=>{const [id,...name]=r.split(/\t| +/);return {id,name:name.join(' ')}}),limit:money(f.limit),opening:money(f.opening),active:f.active==='yes'}),'تم حفظ العميل',auditMeta('catalog.customer.save','customer',f.id))))}
function openProduct(id){let p=db.products.find(x=>x.id===id)||{};dialog(id?'تعديل الصنف':'صنف جديد',field('الباركود','id',p.id,'text',id?'readonly required':'required')+field('الاسم','name',p.name,'text','required')+field('سعر الكرتونة','price',(p.price||0)/100,'number','min="0" step="0.01" required')+select('الحالة','active',[['yes','نشط'],['no','غير نشط']],p.active===false?'no':'yes'),'حفظ',async f=>finish(await mutate(d=>saveProduct(d,{...f,price:money(f.price),active:f.active==='yes'}),'تم حفظ الصنف',auditMeta('catalog.product.save','product',f.id))))}
function openReceipt(){dialog('إيصال قبض',field('رقم الإيصال','id',nextNumber(db,'REC'),'text','required')+field('تاريخ القبض','date',today(),'date','required')+select('الفاتورة','invoiceId',optionsInvoice(),'','required')+field('المبلغ','amount','','number','min="0.01" step="0.01" required')+select('طريقة السداد','method',[['نقدي','نقدي'],['تحويل','تحويل'],['بطاقة','بطاقة']])+field('مرجع / ملاحظات','notes')+accountPostingField(),'تسجيل القبض',async f=>finish(await mutate(d=>{const amount=money(f.amount),open=Math.min(invoiceBalance(d,f.invoiceId,f.date)??0,invoiceBalance(d,f.invoiceId)??0);if(amount>open)throw Error('المبلغ أكبر من مستحق الفاتورة؛ استخدم القبض المتعدد أو الدفعة المقدمة.');const r=addReceipt(d,{...f,amount});mapPostedSource(d,'receipt',r.id,f.accountId)},'تم تسجيل الإيصال',auditMeta('payment.post','receipt',f.id,f.date))))}

// The same central invoice-balance function is used by the form and model.
// Index-based input names avoid embedding arbitrary invoice IDs in markup.
const paymentInvoices=(customerId,at)=>db.invoices.filter(i=>i.customerId===customerId&&i.status==='posted'&&i.date<=at).map(i=>({...i,payable:Math.min(invoiceBalance(db,i.id,at),invoiceBalance(db,i.id))})).filter(i=>i.payable>0);
const allocationFields=rows=>'<div class="span3"><h3>توزيع المبلغ على الفواتير</h3>'+(rows.length?rows.map((i,index)=>field(esc(i.id)+' · المتاح '+fmt(i.payable),'allocation-'+index,'','number',`min="0" max="${i.payable/100}" step="0.01"`)).join(''):'<p class="hint">لا توجد فواتير مفتوحة متاحة في هذا التاريخ.</p>')+'</div>';
const allocationsFrom=(rows,f)=>rows.map((i,index)=>({invoiceId:i.id,amount:money(f['allocation-'+index]||0)})).filter(a=>a.amount>0);
function openCustomerPayment(){
 dialog('قبض متعدد / دفعة مقدمة',select('العميل','customerId',optionsCustomer(),'','required')+field('تاريخ القبض','date',today(),'date','required'),'التالي',async f=>{
  const customerId=f.customerId,at=date(f.date),rows=paymentInvoices(customerId,at);
  dialog('قبض '+esc(customerName(customerId)),field('رقم الإيصال','id',nextNumber(db,'REC'),'text','required')+field('التاريخ','date',at,'date','readonly required')+field('المبلغ المقبوض','amount','','number','min="0.01" step="0.01" required')+select('طريقة السداد','method',[['نقدي','نقدي'],['تحويل','تحويل'],['بطاقة','بطاقة']])+field('مرجع / ملاحظات','notes')+accountPostingField()+allocationFields(rows)+'<label class="span3"><input type="checkbox" name="confirmAdvance" value="yes"> أوافق على تسجيل أي مبلغ غير موزع كدفعة مقدمة للعميل</label>','تسجيل القبض',async x=>finish(await mutate(d=>{const p=postCustomerPayment(d,{...x,customerId,date:at,amount:money(x.amount),allocations:allocationsFrom(rows,x),confirmAdvance:x.confirmAdvance==='yes'},invoiceBalance);mapPostedSource(d,'payment',p.id,x.accountId)},'تم تسجيل القبض مرة واحدة',auditMeta('payment.post','payment',x.id,at))));
 });
}
function openAdvanceAllocation(id){
 const p=(db.customerPayments||[]).find(x=>x.id===id);if(!p||p.reversed)return;
 const at=today(),position=paymentAllocationAt(p,at),rows=paymentInvoices(p.customerId,at);
 dialog('تخصيص دفعة مقدمة '+esc(id),'<div class="hint span3">المتاح '+fmt(position.unapplied)+'؛ لا تسجل هذه العملية قبضًا جديدًا.</div>'+field('رقم التخصيص','id',nextNumber(db,'ALC'),'text','required')+field('التاريخ','date',at,'date','readonly required')+field('ملاحظات','notes')+allocationFields(rows),'اعتماد التخصيص',async f=>finish(await mutate(d=>allocateCustomerAdvance(d,id,{id:f.id,date:at,notes:f.notes,allocations:allocationsFrom(rows,f)},invoiceBalance),'تم تخصيص الدفعة المقدمة',auditMeta('payment.allocate','allocation',f.id,at))));
}
function openPaymentReversal(id){
 const p=(db.customerPayments||[]).find(x=>x.id===id);if(!p||p.reversed)return;
 dialog('عكس قبض '+esc(id),'<div class="hint warning span3">سيتم عكس '+fmt(p.amount)+' وإعادة المستحقات وفق التخصيص الأصلي، مع بقاء الإيصال في السجل.</div>'+field('رقم العكس','id',nextNumber(db,'REV'),'text','required')+field('التاريخ','date',today(),'date','required')+field('سبب العكس','reason','','text','required minlength="3" maxlength="250"'),'اعتماد العكس',async f=>finish(await mutate(d=>reverseCustomerPayment(d,id,f),'تم تسجيل العكس',auditMeta('payment.reverse','payment-reversal',f.id,f.date))));
}
function printCustomerPayment(id){
 const p=(db.customerPayments||[]).find(x=>x.id===id);if(!p)return;
 const position=paymentAllocationAt(p,'9999-12-31');
 documentPrint('إيصال قبض '+p.id,[['العميل',customerName(p.customerId)],['التاريخ',p.date],['طريقة السداد',p.method],['المبلغ',fmt(p.amount)],['الحالة',p.reversed?'معكوس':'مرحّل'],...position.allocations.map(a=>['فاتورة '+a.invoiceId,fmt(a.amount)]),['الرصيد المقدم',fmt(position.unapplied)],['ملاحظات',p.notes],...(p.reversed?[['رقم العكس',p.reversed.id],['تاريخ العكس',p.reversed.date],['سبب العكس',p.reversed.reason]]:[])]);
}
function openCheque(){dialog('استلام ورقة قبض',field('رقم الإيصال','id',nextNumber(db,'CHQ'),'text','required')+select('الفاتورة','invoiceId',optionsInvoice(),'','required')+field('تاريخ الاستلام','date',today(),'date','required')+field('رقم الشيك','number','','text','required')+field('البنك','bank','','text','required')+field('المبلغ','amount','','number','min="0.01" step="0.01" required')+field('الاستحقاق','due',today(),'date','required')+field('ملاحظات','notes')+'<div class="hint span3">الاستلام لا يخفض المديونية حتى يتم التحصيل الفعلي.</div>','تسجيل الاستلام',async f=>finish(await mutate(d=>addCheque(d,{...f,amount:money(f.amount)}),'تم استلام الورقة',auditMeta('cheque.receive','cheque',f.id,f.date))))}
function openChequeAction(id){const c=db.cheques.find(x=>x.id===id);if(!c)return;const st=chequeStatus(c);dialog('إجراء ورقة قبض '+esc(id),select('الإجراء','status',(st==='received'?['cleared','returned','cancelled']:['returned']).map(s=>[s,status[s]]))+field('تاريخ الإجراء','date',today(),'date','required')+(st==='received'&&accountOpts('bank').length>1?select('حساب البنك عند التحصيل','accountId',accountOpts('bank')):'')+'<div class="hint span3">لن يُكرر تحصيل أو ارتداد الورقة؛ سيُحفظ تاريخ الإجراء. التحصيل بالحساب المحدد إن وجد فقط.</div>','اعتماد الإجراء',async f=>finish(await mutate(d=>{if(f.status==='cleared'&&accountOpts('bank').length>1&&!f.accountId)throw Error('اختر حساب البنك للتحصيل');chequeAction(d,id,f.status,f.date);if(f.status==='cleared')mapPostedSource(d,'cheque',id,f.accountId)},'تم تسجيل حركة الورقة',auditMeta(({cleared:'cheque.clear',returned:'cheque.return',cancelled:'cheque.cancel'})[f.status],'cheque',id,f.date))))}
function openReturn(){dialog('اختيار الفاتورة الأصلية',select('الفاتورة','invoiceId',optionsInvoice(),'','required'),'التالي',async f=>{const i=invoice(db,f.invoiceId);if(!i){notify('اختر فاتورة',true);return}dialog('مرتجع مبيعات · '+esc(i.id),field('رقم المرتجع','id',nextNumber(db,'RET'),'text','required')+field('التاريخ','date',today(),'date','required')+field('سبب المرتجع','notes','','text','required')+ '<div class="span3"><h3>الكميات المتاحة</h3>'+i.lines.map(l=>field(esc(l.name)+' · المتاح '+qty(l.qty-returnedQty(db,i.id,l.id)),'qty-'+l.id,0,'number',`min="0" max="${Math.max(0,l.qty-returnedQty(db,i.id,l.id))}" step="0.0001"`)).join('')+'</div>','اعتماد المرتجع',async x=>finish(await mutate(d=>addReturn(d,{...x,invoiceId:i.id,lines:i.lines.map(l=>({lineId:l.id,qty:Number(x['qty-'+l.id])})).filter(l=>l.qty>0)}),'تم تسجيل المرتجع',auditMeta('sales.return','return',x.id,x.date))))})}
function pickFile(accept,callback){const input=document.createElement('input');input.type='file';input.accept=accept;input.onchange=()=>{if(input.files[0])callback(input.files[0])};input.click()}
async function importFile(file){try{notify('جاري قراءة الملف محلياً...');const parsed=await readWorkbook(await file.arrayBuffer());const snapshot=await restoreWorkbook(parsed);if(snapshot){const occupied=db.imported||['products','customers','invoices','receipts','cheques','returns','adjustments','versions','customerPayments','paymentPlans'].some(k=>db[k]?.length)||!!db.treasury||!!db.administration;if(occupied){if(JSON.stringify({...db,revision:0,imported:false})===JSON.stringify({...snapshot,revision:0,imported:false})){notify('هذه النسخة مطابقة للبيانات الحالية؛ لم تتكرر أي حركة');return}throw Error('هذه نسخة استعادة كاملة. لا تُستبدل بيانات موجودة بها. استخدم القالب الأصلي للتحديث أو مساحة فارغة للاستعادة.')}dialog('استعادة Excel كاملة',`<p>تتضمن النسخة ${snapshot.customers.length} عميلًا و${snapshot.invoices.length} فاتورة وجميع السجلات والإعدادات. لن تُستبدل بيانات قائمة.</p>`);dlg._backup=snapshot;dlg.querySelector('footer').insertAdjacentHTML('afterbegin',btn('استعادة','confirm-restore','','primary'));return}const result=workbookState(parsed);const hasExisting=!!(db.imported||db.products.length||db.customers.length||db.invoices.length||db.receipts.length||db.cheques.length||db.returns.length);const plan=result.errors.length?null:mergeWorkbook(db,result.db);imported={result,plan,revision:db.revision,hasExisting};const labels={products:'الأصناف',customers:'العملاء',invoices:'الفواتير',receipts:'التحصيلات',cheques:'الشيكات',returns:'المرتجعات'};const cl={newProducts:'أصناف جديدة',updatedProducts:'تحديث أصناف',newCustomers:'عملاء جدد',updatedCustomers:'تحديث عملاء',newInvoices:'فواتير جديدة',newReceipts:'تحصيلات جديدة',newCheques:'شيكات جديدة',updatedCheques:'حالات شيكات محدثة',newReturns:'مرتجعات جديدة',unchanged:'سجلات مطابقة'};
 dialog(hasExisting?'مراجعة تحديث Excel':'مراجعة استيراد Excel',`<div class="hint">لم تُرفع البيانات. لن تُحذف أي حركة موجودة أو تتكرر.</div><div class="cards">${Object.entries(hasExisting&&plan?plan.changes:result.counts).map(([k,v])=>card((hasExisting?cl:labels)[k]||k,qty(v))).join('')}</div>${result.warnings.map(w=>`<p class="hint warning">${esc(w.message)}: ${w.count}</p>`).join('')}${result.errors.map(e=>`<p class="error">${esc(e)}</p>`).join('')}${(plan?.errors||[]).map(e=>`<p class="error">${esc(e.kind)} ${esc(e.id)}: ${esc(e.message)}</p>`).join('')}${plan?.db?btn(hasExisting?'اعتماد التحديث دون تكرار':'اعتماد الاستيراد في مساحة فارغة','confirm-import','','primary'):''}${hasExisting?btn('تنزيل نسخة احتياطية أولاً','backup'):''}`)}catch(e){notify(e.message,true)}}
function downloadable(name,content,type){const url=URL.createObjectURL(new Blob([content],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
const csvCell=v=>'"'+(typeof v==='number'?String(v):String(v??'').replace(/^[=+@-]/,"'$&")).replace(/"/g,'""')+'"';
function csv(name,headers,rows){downloadable(name+'.csv','\uFEFF'+[headers,...rows].map(r=>r.map(csvCell).join(',')).join('\r\n'),'text/csv;charset=utf-8')}

const xlsxType='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const pageTitle=()=>nav.find(n=>n[0]===page)?.[1]||'تقرير';
function displayValue(s,header){
 const v=String(s??'').trim();
 if(/ ج\.م$/.test(v)){const num=Number(v.replaceAll(',','').replace(' ج.م',''));if(Number.isFinite(num))return num}
 if(/المبلغ|الرصيد|الكمية|الأيام|أيام التأخير|القيمة|السعر|الصافي|المتبقي|مدين|دائن/.test(header)&&/^-?[\d,.]+$/.test(v)){const num=Number(v.replaceAll(',',''));if(Number.isFinite(num))return num}
 return v;
}
function pageSheets(){
 const out=[];
 if(page==='invoice'){
  refresh();const t=invoiceTotals(draft.lines.map(l=>({...l,discountRate:l.discountRate??draft.discountRate})),draft.taxRate);
  out.push({name:'بيانات الفاتورة',title:'مسودة غير محفوظة',headerRow:3,headers:['البيان','القيمة'],rows:[['رقم المسودة',draft.id],['العميل',customer(db,draft.customerId)?.name||''],['التاريخ',draft.date],['الاستحقاق',draft.due],['الصافي',t.total/100],['الضريبة',t.tax/100],['ملاحظات',draft.notes]]});
  out.push({name:'بنود الفاتورة',title:'بنود المسودة',headerRow:3,headers:['الباركود','الصنف','الكمية','السعر','الخصم','الإجمالي'],rows:t.lines.map(l=>[l.productId,l.name,l.qty,l.price/100,l.discount/100,l.total/100])});
  return out;
 }
 const cards=[...$('#main').querySelectorAll('.card')].map(c=>[c.querySelector('small')?.textContent||'',displayValue(c.querySelector('strong')?.textContent||'','القيمة')]);
 if(cards.length)out.push({name:'المؤشرات',title:pageTitle(),headerRow:3,headers:['المؤشر','القيمة'],rows:cards});
 for(const [id,{headers,result}] of tableRegistry){
  if(!id.startsWith(page+':'))continue;
  const keep=headers.map((h,i)=>({h,i})).filter(({h,i})=>!['الإجراء','الإجراءات','التفاصيل','كشف الحساب','المصدر'].includes(h)&&!(h==='المستند'&&result.some(r=>String(r[i]).includes('data-action='))));
  out.push({name:'جدول '+(out.length+1),title:pageTitle(),headerRow:3,headers:keep.map(x=>x.h),rows:result.map(r=>keep.map(x=>displayValue(cellText(r[x.i]),x.h)))});
 }
 if(!out.length){
  if(page==='settings')out.push(reportSheets(db).find(s=>s.name==='إعدادات النظام'));
  else if(page==='imports')out.push(reportSheets(db).find(s=>s.name==='تعليمات'));
  else out.push({name:'تقرير',title:pageTitle(),headerRow:3,headers:['الحالة'],rows:[]});
 }
 return out;
}
function documentPrint(title,rows){
 dialog(esc(title),'<div class="invoice-print report-print"><h1>'+esc(db.settings.name)+'</h1><h2>'+esc(title)+'</h2>'+rows.map(([k,v])=>'<p><strong>'+esc(k)+': </strong>'+esc(v)+'</p>').join('')+'</div>');
 dlg.querySelector('footer').insertAdjacentHTML('afterbegin',btn('طباعة','print','','primary'));
}
function printPage(){
 const sheets=pageSheets();
 dialog(esc(pageTitle()),'<div class="invoice-print report-print" dir="rtl"><h1>'+esc(db.settings.name)+'</h1><h2>'+esc(pageTitle())+'</h2><p>تاريخ الطباعة: '+today()+'</p>'+sheets.map(s=>'<h3>'+esc(s.name)+'</h3><table><thead><tr>'+s.headers.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+s.rows.map(row=>'<tr>'+row.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table>').join('')+'</div>');
 dlg.querySelector('footer').insertAdjacentHTML('afterbegin',btn('طباعة','print','','primary'));
}


function openBulkInvoice(){
 refresh();if(!draft)return;
 dialog('لصق أكواد وكميات',`<div class="hint span3">الصق أكواد الأصناف كل كود في سطر. يمكنك لصق عمودين من Excel (الكود ثم الكمية) مباشرة، أو لصق الكميات المنفصلة بنفس ترتيب الأكواد. إذا لم تدخل كميات، تُضاف قطعة واحدة لكل كود.</div><label class="span3">الأكواد أو عمودا الكود والكمية<textarea name="codes" aria-label="أكواد الأصناف" rows="8" dir="ltr" spellcheck="false" maxlength="100000" placeholder="3143613803&#10;3147407354" required></textarea></label><label class="span3">الكميات (اختياري إذا لصقت الكود فقط)<textarea name="quantities" aria-label="الكميات" rows="5" dir="ltr" spellcheck="false" maxlength="30000" placeholder="12&#10;6"></textarea></label><p id="bulk-invoice-error" role="alert" class="error span3" style="white-space:pre-line" hidden></p>`,'إضافة البنود',async f=>{
  const error=$('#bulk-invoice-error',dlg);
  try{
   const result=bulkInvoiceLines(db.products,draft.lines,f.codes,f.quantities,draft.discountRate);
   draft.lines=result.lines;
   dlg.close();render();notify('تمت إضافة '+result.count+' صنف من '+result.rows+' سطر. راجع الكميات قبل الحفظ.');focusBarcode();
  }catch(e){error.textContent=e.message;error.hidden=false;}
 });
}
async function addBarcode(){refresh();const q=$('#barcode').value.trim();const found=db.products.filter(p=>p.active&&(p.id===q||p.name===q));if(found.length!==1){notify('الباركود أو اسم الصنف غير محدد',true);return}const p=found[0];let l=draft.lines.find(l=>l.productId===p.id);if(l)l.qty++;else draft.lines.push({productId:p.id,name:p.name,price:p.price,qty:1,discountRate:draft.discountRate});render();focusBarcode(true)}
async function runAction(action,id){
 switch(action){
 case 'menu':setMobileOpen(!mobileOpen);break;
 case 'toggle-group':if(page==='invoice'&&draft)refresh();if(sidebarCompact){sidebarCompact=false;try{localStorage.setItem('ledge-customer-sidebar','expanded')}catch{}}activeGroup=activeGroup===id?'':id;render();break;
 case 'sidebar-collapse':if(page==='invoice'&&draft)refresh();sidebarCompact=!sidebarCompact;try{localStorage.setItem('ledge-customer-sidebar',sidebarCompact?'compact':'expanded')}catch{}render();break;
 case 'navigate':go(id);break;
 case 'dismiss-payment-alert':dismissFloating();break;
 case 'open-alerts':dismissFloating();period.to=today();if(period.from>period.to)period.from=period.to;alertDays=db.settings.alertDays;go('alerts');break;
 case 'new-invoice':if(page==='invoice'&&draft?.lines.length){notify('احفظ الفاتورة الحالية أو امسح المدخلات أولاً');break}draft=makeDraft();go('invoice');break;
 case 'close-column-filter':closeFilter();break;
 case 'apply-column-filter':changeFilter('apply');break;
 case 'reset-column-filter':changeFilter('reset');break;
 case 'sort-column':changeFilter('sort',Number(id));break;
 case 'clear-table-filters':columnStates.delete(id);offset=0;render();break;
 case 'prev':offset=Math.max(0,offset-20);render();break;case 'next':offset+=20;render();break;
 case 'customer':openCustomer(id);break;case 'product':openProduct(id);break;case 'receipt':openReceipt();break;case 'local-operator':openLocalOperator();break;case 'period-close':openPeriodClose();break;case 'period-view':openPeriodView(id);break;case 'credit-adjust':openCreditAdjustment();break;case 'credit-reverse':openCreditReverse(id);break;case 'treasury-account':openTreasuryAccount();break;case 'treasury-transfer':openTreasuryTransfer();break;case 'treasury-adjust':openTreasuryAdjustment();break;case 'treasury-map':openTreasuryMap();break;case 'treasury-match':openTreasuryMatch();break;case 'treasury-archive':openTreasuryArchive(id);break;case 'plan-new':openPlan();break;case 'plan-detail':openPlanDetail(id);break;case 'plan-cancel':openPlanCancel(id);break;case 'customer-payment':openCustomerPayment();break;case 'advance-allocate':openAdvanceAllocation(id);break;case 'payment-reverse':openPaymentReversal(id);break;case 'payment-detail':printCustomerPayment(id);break;case 'cheque':openCheque();break;case 'cheque-action':openChequeAction(id);break;case 'return':openReturn();break;
 case 'receipt-detail':{const r=db.receipts.find(x=>x.id===id);if(r)documentPrint('إيصال قبض '+r.id,[['العميل',customerName(r.customerId)],['الفاتورة',r.invoiceId],['التاريخ',r.date],['طريقة السداد',r.method],['المبلغ',fmt(r.amount)],['ملاحظات',r.notes]]);break}
 case 'cheque-detail':{const c=db.cheques.find(x=>x.id===id);if(!c)break;dialog('ورقة قبض '+esc(c.id),`<p>البنك: ${esc(c.bank)} · ${esc(c.number)} · ${fmt(c.amount)}</p><p>العميل: ${esc(customerName(c.customerId))} · الفاتورة: ${esc(c.invoiceId)}</p>${table(['التاريخ','الحالة'],[[c.date,'مستلم'],...c.events.map(e=>[e.date,status[e.status]])],{paginate:false})}`);dlg.querySelector('footer').insertAdjacentHTML('afterbegin',btn('طباعة','print','','primary'));break}
 case 'return-detail':{const r=db.returns.find(x=>x.id===id);if(r)dialog('مرتجع '+esc(r.id),`<p>الفاتورة: ${esc(r.invoiceId)} · ${fmt(r.amount)}</p>${table(['الصنف','الكمية','القيمة'],r.lines.map(l=>[esc(l.name),qty(l.qty),fmt(l.amount)]),{paginate:false})}`);if(r)dlg.querySelector('footer').insertAdjacentHTML('afterbegin',btn('طباعة','print','','primary'));break}
 case 'statement':statementId=id;go('statement');break;
 case 'show-invoice':{const i=db.invoices.find(x=>x.id===id);if(i)printInvoice(i);else notify('المستند غير موجود',true);break}
 case 'version':{const v=db.versions[+id];if(v)printInvoice(v.document,true);break}
 case 'print':window.print();break;
 case 'print-page':printPage();break;
 case 'export-page':downloadable('Ledge-'+page+'-'+today()+'.xlsx',makeWorkbook(pageSheets()),xlsxType);break;
 case 'export-all':downloadable('Ledge-complete-'+today()+'.xlsx',await fullWorkbook(db,period.to),xlsxType);break;
 case 'edit-invoice':{const i=invoice(db,id);if(!i)break;if(linked(db,id)){notify('لا يمكن تعديل فاتورة مرتبطة بتحصيل أو شيك أو مرتجع.',true);break}draft={...structuredClone(i),discountRate:0,edit:true};go('invoice');break}
 case 'void-invoice':dialog('إلغاء فاتورة '+esc(id),'<div class="hint warning">تبقى نسخة محفوظة في الأرشيف. لا يمكن إلغاء مستند مرتبط بتحصيل أو شيك أو مرتجع.</div>',null);dlg.querySelector('footer').insertAdjacentHTML('afterbegin',btn('تأكيد الإلغاء','confirm-void',id,'danger'));break;
 case 'confirm-void':finish(await mutate(d=>voidInvoiceWithAdjustmentGuard(d,id),'تم إلغاء الفاتورة مع حفظ النسخة السابقة',auditMeta('sales.void','invoice',id)));break;
 case 'bulk-invoice':openBulkInvoice();break;
 case 'barcode-add':await addBarcode();break;case 'remove-line':refresh();draft.lines.splice(+id,1);render();break;
 case 'clear-draft':dialog('مسح المدخلات','<p>هذا لا يحذف أي فاتورة محفوظة، فقط المدخلات الحالية.</p>');dlg.querySelector('footer').insertAdjacentHTML('afterbegin',btn('مسح','confirm-clear','','danger'));break;
 case 'confirm-clear':draft=makeDraft();dlg.close();render();break;
 case 'save-invoice':refresh();{const f=$('#invoice-form');if(!f.reportValidity())break;const snapshot=structuredClone(draft);let ok=await mutate(d=>saveInvoiceWithCreditLimit(d,{...snapshot,lines:snapshot.lines.map(l=>({...l,discountRate:l.discountRate??snapshot.discountRate}))},{edit:snapshot.edit}),'تم حفظ الفاتورة بدون طباعة',auditMeta(snapshot.edit?'sales.edit':'sales.create','invoice',snapshot.id,snapshot.date));if(ok){draft=null;go('invoices')}}break;
 case 'dialog-submit':await submitDialog();break;case 'close-dialog':dlg.close();break;
 case 'open-import':pickFile('.xlsx,.xlsm',importFile);break;
 case 'save-settings':{const form=$('#settings-form');if(!form?.reportValidity())break;const f=Object.fromEntries(new FormData(form));if(await mutate(d=>saveSettings(d,f),'تم حفظ إعدادات المنشأة',auditMeta('settings.update','settings','company'))){alertDays=db.settings.alertDays;render()}break;}
 case 'confirm-import':if(!imported?.plan?.db)break;{const input=structuredClone(imported.result.db),rev=imported.revision,update=imported.hasExisting;const ok=await mutate(d=>{if(d.revision!==rev)throw Error('تغيرت البيانات بعد المعاينة. اختر الملف من جديد للمراجعة');const plan=mergeWorkbook(d,input);if(plan.errors.length||!plan.db)throw Error('تعارضت بيانات الشيت مع السجل الحالي. لم تُحفظ أي حركة');Object.assign(d,plan.db)},update?'تم تحديث البيانات دون تكرار الحركات':'تم استيراد الملف وحفظه محلياً',auditMeta('data.import','workbook','import-'+rev));finish(ok);if(ok)imported=null}break;
 case 'backup':downloadable('Ledge-backup-'+today()+'.json',JSON.stringify(db,null,2),'application/json');break;
 case 'restore':pickFile('.json',async f=>{try{const b=assertState(JSON.parse(await f.text()));dialog('استعادة نسخة احتياطية',`<p>تتضمن ${b.customers.length} عميلًا و${b.invoices.length} فاتورة. متاح فقط في مساحة فارغة.</p>`);dlg.querySelector('footer').insertAdjacentHTML('afterbegin',btn('استعادة','confirm-restore','','primary'));dlg._backup=b}catch(e){notify(e.message,true)}});break;
 case 'confirm-restore':{const b=dlg._backup;if(!b)break;finish(await mutate(d=>{if(d.imported||['products','customers','invoices','receipts','cheques','returns','adjustments','versions','customerPayments','paymentPlans'].some(k=>d[k]?.length)||!!d.treasury||!!d.administration)throw Error('المساحة ليست فارغة');Object.assign(d,b)},'تمت استعادة النسخة',{...auditMeta('data.import','backup','restore'),restore:true}));break}
 case 'demo':finish(await mutate(d=>{if(d.customers.length||d.products.length||d.imported)throw Error('توجد بيانات بالفعل؛ لم تتغير');saveCustomer(d,{id:'DEMO-1',name:'عميل تجريبي',opening:0,start:today()});saveProduct(d,{id:'DEMO-100',name:'صنف تجريبي',price:12500})},'تم تجهيز عميل وصنف تجريبيين',auditMeta('data.import','demo','demo')));break;
 case 'csv-statement':{let rr=movements(db,statementId,period.to).filter(r=>r.date>=period.from);csv('customer-statement',['التاريخ','المستند','الحركة','مدين','دائن','ورقة قبض'],rr.map(r=>[r.date,r.id,r.type,r.debit/100,r.credit/100,r.face/100]));break}
 case 'csv-aging':csv('aging',['العميل','الفاتورة','الاستحقاق','القيمة','المتبقي','أيام التأخير'],aging(db,period.to).map(i=>[i.customerName,i.id,i.due,i.total/100,i.open/100,i.late]));break;
 case 'csv-alerts':csv('payment-plan',['النوع','المستند','العميل','الاستحقاق','القيمة','الأيام'],workspaceAlerts(db,period.to,alertDays).map(r=>[r.type,r.id,customerName(r.customerId),r.due,r.amount/100,r.days]));break;
 case 'csv-movements':csv('movements',['التاريخ','المستند','العميل','الحركة','مدين','دائن','ورقة القبض'],movements(db,null,period.to).filter(r=>r.date>=period.from).map(r=>[r.date,r.id,customerName(r.customerId),r.type,r.debit/100,r.credit/100,r.face/100]));break;
 }
}
const pendingActions=new Set(['save-invoice','save-settings','confirm-void','confirm-import','confirm-restore','demo','export-all','export-page']);
const inFlight=new Set();
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-action]');if(!b||b.disabled)return;
 const action=b.dataset.action,id=b.dataset.id||'';
 e.preventDefault();
 if(dlg.contains(b)&&dialogPending)return;
 if(action==='column-filter'){openFilter(b,b.dataset.table,Number(id));return}
 if(action==='dialog-submit'){void submitDialog();return}
 if(dlg.contains(b)&&pendingActions.has(action)){
  void withDialogPending(b,()=>runAction(action,id)).catch(x=>notify(x.message,true));return
 }
 const operation=action+':'+id;
 if(pendingActions.has(action)&&inFlight.has(operation))return;
 if(pendingActions.has(action)){
  inFlight.add(operation);
  // Include equivalent controls (e.g. the two settings save buttons).
  const copies=[...document.querySelectorAll('button[data-action]')].filter(c=>c.dataset.action===action&&(c.dataset.id||'')===id);
  const restore=copies.map(showPending);
  Promise.resolve(runAction(action,id)).catch(x=>notify(x.message,true)).finally(()=>{inFlight.delete(operation);restore.forEach(fn=>fn())});
 }else{
  b.disabled=true;
  Promise.resolve(runAction(action,id)).catch(x=>notify(x.message,true)).finally(()=>{if(b.isConnected)b.disabled=false});
 }
});
dlg.addEventListener('cancel',e=>{if(dialogPending)e.preventDefault()});
 // Visual feedback only: no synthetic clicks, capture, or prevention of scroll.
let pressedControl=null,pressedPointer=null;
function releasePress(event){
 if(event?.pointerId!==undefined&&event.pointerId!==pressedPointer)return;
 pressedControl?.classList.remove('control-pressed');pressedControl=null;pressedPointer=null;
}
document.addEventListener('pointerdown',event=>{
 const control=event.target.closest('button:not(:disabled),a[href],summary');
 if(!control||!event.isPrimary||event.button!==0)return;
 releasePress();pressedControl=control;pressedPointer=event.pointerId;control.classList.add('control-pressed');
},{passive:true});
for(const type of ['pointerup','pointercancel'])document.addEventListener(type,releasePress,{passive:true});
document.addEventListener('pointerout',event=>{if(pressedControl&&!pressedControl.contains(event.relatedTarget))releasePress(event)},{passive:true});
window.addEventListener('blur',()=>releasePress());

document.addEventListener('submit',e=>{e.preventDefault();if(e.target.id==='dialog-form')submitDialog()});
document.addEventListener('input',e=>{if(e.target.id==='filter-search'){const q=e.target.value.trim().toLowerCase();document.querySelectorAll('.filter-option').forEach(l=>l.hidden=!l.textContent.toLowerCase().includes(q));return}if(e.target.id==='search'){query=e.target.value;offset=0;tableRegistry.clear();const start=e.target.selectionStart;$('#main').innerHTML=views[page]();const f=$('#search');f.focus({preventScroll:true});f.setSelectionRange(start,start)}});
document.addEventListener('change',e=>{let t=e.target;if(filterMenu&&t.id==='filter-all'){filterMenu.selected=new Set(t.checked?filterMenu.values:[]);document.querySelectorAll('[data-filter-value]').forEach(x=>x.checked=t.checked);return}if(filterMenu&&t.dataset.filterValue!==undefined){const v=filterMenu.values[+t.dataset.filterValue];t.checked?filterMenu.selected.add(v):filterMenu.selected.delete(v);document.querySelector('#filter-all').checked=filterMenu.selected.size===filterMenu.values.length;return}if(t.id==='from'||t.id==='to'){if(!t.value)return;period[t.id]=t.value;if(period.from>period.to)period.from=period.to;offset=0;render()}else if(t.dataset.itemSalesFilter){itemSalesFilters[t.dataset.itemSalesFilter]=t.value;if(t.dataset.itemSalesFilter==='customerId')itemSalesFilters.representativeId='';offset=0;render()}else if(t.id==='report-dimension'){reportDimension=t.value;offset=0;render()}else if(t.id==='statement-customer'){statementId=t.value;offset=0;render()}else if(t.id==='alert-days'){alertDays=Math.min(365,Math.max(0,Number(t.value)||0));render()}else if(page==='invoice'&&(t.dataset.line!==undefined||t.closest('#invoice-form'))){refresh();if(t.name==='customerId'){draft.representativeId='';render();return}if(t.dataset.line!==undefined){let l=draft.lines[Number(t.dataset.line)],f=t.dataset.field;l[f]=f==='price'?money(t.value):Number(t.value)}else if(t.name==='discountRate'){draft.lines.forEach(l=>l.discountRate=draft.discountRate)}else if(t.name!=='taxRate'){return}render()}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&filterMenu){closeFilter();return}if(e.target.id==='barcode'&&e.key==='Enter'){e.preventDefault();addBarcode()}});
document.addEventListener('pointerdown',e=>{if(!e.target.closest('.notification-menu')){const menu=$('.notification-menu');if(menu)menu.open=false}if(filterMenu&&!e.target.closest('#column-popover')&&!e.target.closest('.column-filter'))closeFilter()});window.addEventListener('resize',()=>{if(mobileOpen&&!phoneLayout())setMobileOpen(false);syncViewport();if(phoneLayout())positionFilter();else closeFilter()});
window.visualViewport?.addEventListener('resize',()=>{syncViewport();positionFilter()});
window.visualViewport?.addEventListener('scroll',()=>{syncViewport();positionFilter()});
dlg.addEventListener('close',syncScrollLock);
document.addEventListener('scroll',e=>{if(filterMenu&&!e.target.closest?.('#column-popover')){if(phoneLayout()&&$('#column-popover')?.contains(document.activeElement))positionFilter();else closeFilter()}},true);
window.addEventListener('hashchange',()=>{const p=location.hash.slice(1);if(views[p]&&p!==page){if(page==='invoice'&&draft)refresh();page=p;query='';offset=0;activeGroup=groupFor(p);mobileOpen=false;render()}});
page=views[location.hash.slice(1)]?location.hash.slice(1):'dashboard';activeGroup=groupFor(page);render();
// Fence the previous writer before the next business operation. The key and
// all document data stay unchanged; the older tab fails its schema guard.
if(!broken&&navigator.locks)void repository.upgrade().then(live=>{if(live.revision!==db.revision){if(!dlg.open&&page!=='invoice'){db=live;render()}else notify('تغيرت البيانات أثناء تحديث النسخة. راجع الحفظ قبل المتابعة.',true)}}).catch(e=>{broken=true;notify('تعذر تأمين نسخة الحفظ. أعد فتح النظام وراجع النسخة الاحتياطية قبل أي حركة.',true);render()});
let alertDay=today();setInterval(()=>{const now=today();if(now!==alertDay){alertDay=now;refreshNotifications()}},60_000);
