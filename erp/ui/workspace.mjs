import {createExcel} from './excel.mjs';
import {createReports,sections} from './reports.mjs';
const by=x=>document.getElementById(x),scene=by('scene');
const e=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
const number=new Intl.NumberFormat('ar-EG'),cash=new Intl.NumberFormat('ar-EG',{style:'currency',currency:'EGP'});
const money=x=>cash.format(x/100),n=x=>number.format(x);
const button=(name,act,value='',style='')=>'<button class="btn '+style+'" type="button" data-act="'+act+'" data-value="'+e(value)+'">'+e(name)+'</button>';
const opt=(items,value)=>items.map(([k,v])=>'<option value="'+e(k)+'" '+(k===value?'selected':'')+'>'+e(v)+'</option>').join('');
const select=(title,id,items,value='')=>'<label class="form">'+e(title)+'<select id="'+id+'" name="'+id+'" required>'+opt(items,value)+'</select></label>';
const input=(title,name,type,attrs='')=>'<label class="form">'+e(title)+'<input name="'+name+'" type="'+type+'" '+attrs+' required></label>';
const title=(header,sub)=>'<div class="erp-top"><h1>'+e(header)+'</h1><p class="muted">'+e(sub)+'</p></div>';
const table=(columns,rows)=>'<div class="erp-table"><table><thead><tr>'+columns.map(c=>'<th scope="col">'+e(c)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(value=>'<td>'+e(value)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
let ctx=null,branch='',view='',channel='wholesale',unit='carton',vehicle='',customer='',busy=false, pending=null;
const draft=new Map();
let discountText='';
const percent=new Intl.NumberFormat('ar-EG',{style:'percent',maximumFractionDigits:2});
const pct=bps=>percent.format(bps/10000);
const maxBps=()=>ctx?.maxDiscountBps??0;
function bps(text){
 const digits=String(text??'').trim().replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)%16)).replace(/[٫,]/g,'.');
 if(digits==='')return 0;
 if(!/^\d{1,3}(\.\d{0,2})?$/.test(digits))return null;
 const [whole,fraction='']=digits.split('.');const value=Number(whole)*100+Number(fraction.padEnd(2,'0'));
 return value<=10000?value:null;
}
const tabs={sales:'بيع التوزيع',collect:'تحصيل العميل',treasury:'توريد الخزنة',settings:'إعدادات الفرع',warehouse:'مخزن الفرع',opening:'معاينة أرصدة البداية'};
const message=x=>{by('feedback').textContent=x||'';};
const reports=createReports({api,e,n,money,table,title,select,message,guard,refresh:render});
const excel=createExcel({e,n,money,title,table,refresh:render});
async function api(path,data){
 const r=await fetch(path,{method:data===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',headers:data===undefined?{}:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data),signal:AbortSignal.timeout(15000)});
 const v=await r.json().catch(()=>({}));
 if(!r.ok)throw Object.assign(Error(v.error||'تعذر تنفيذ الطلب.'),{status:r.status});
 return v;
}
function auth(open){
 document.body.classList.toggle('erp-signed',open);
 for(const id of ['nav','logout','work','branch-field'])by(id).hidden=!open;
 by('login-pane').hidden=open;
 if(!open){scene.replaceChildren();by('branch').replaceChildren();ctx=null;branch='';draft.clear();pending=null;discountText='';resetWarehouse();resetOpening();reports.reset();excel.reset();}
}
async function load(id){
 const first=await api('/api/erp/workspace'+(id?'?branch='+encodeURIComponent(id):''));
 if(!first.branches.length){
  ctx=first.reportBranches.length?{...first,role:'report-only'}:null;auth(true);by('branch-field').hidden=true;
  if(ctx)render();else{by('nav').hidden=true;scene.innerHTML=title('لا يوجد فرع مسند','المدير لازم يربط حسابك بفرع قبل التشغيل.');}
  return;
 }
 if(!id) return load(first.branches[0].id);
 if(id!==branch){draft.clear();pending=null;vehicle='';customer='';discountText='';resetWarehouse();resetOpening();}
 ctx=first;branch=id;auth(true);by('branch').innerHTML=opt(ctx.branches.map(b=>[b.id,b.name]),branch);render();
}
const choices=()=>['dashboard',...(ctx.reportBranches.length?[...Object.keys(sections),'excel']:[]),...(ctx.role==='manager'?Object.keys(tabs):ctx.role==='rep'?['sales','collect']:ctx.role==='cashier'?['treasury']:[])];
const stock=(id,v=vehicle)=>ctx.stock.find(x=>x.product===id&&x.vehicle===v)?.boxes??0;
const price=(id,u)=>ctx.prices.find(x=>x.product===id&&x.channel===channel&&x.unit===u)?.cents;
function render(){
 if(!ctx)return;
 const requested=location.hash.slice(1), routes=choices();
 view=routes.includes(requested)?requested:routes[0];if(requested!==view)history.replaceState(null,'','#'+view);
 document.querySelectorAll('#nav a.navlink').forEach(a=>{const tab=a.hash.slice(1);a.hidden=!routes.includes(tab);if(tab===view)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
 scene.innerHTML=view==='dashboard'?reports.dashboard(ctx,routes,tabs):view==='excel'?excel.render(ctx.date):Object.hasOwn(sections,view)?reports.render(view,ctx):({sales,collect,treasury,warehouse,opening,settings}[view])();
 scene.querySelectorAll('button,select').forEach(x=>{if(busy)x.disabled=true;});
}
function invoiceTotals(){
 const rows=[...draft.values()],rate=bps(discountText);
 const valid=rate!==null&&rate<=maxBps();
 const gross=rows.some(x=>price(x.product,x.unit)==null)?null:rows.reduce((a,x)=>a+price(x.product,x.unit)*x.quantity,0);
 const discount=gross==null||!valid?null:Number((BigInt(gross)*BigInt(rate)+5000n)/10000n);
 return {gross,discount,net:discount==null?null:gross-discount,valid,rate};
}
function updateInvoiceTotals(){
 const {discount,net,valid}=invoiceTotals();
 if(by('sale-discount-value'))by('sale-discount-value').textContent=discount==null?'—':money(discount);
 if(by('sale-net'))by('sale-net').textContent=net==null?'—':money(net);
 if(by('discount-warning'))by('discount-warning').hidden=valid;
 if(by('sale-discount'))by('sale-discount').setAttribute('aria-invalid',String(!valid));
 const post=scene.querySelector('[data-act="post-invoice"]');
 if(post)post.disabled=busy||!draft.size||!vehicle||!customer||net==null;
}
function settings(){
 const branchName=ctx.branches.find(b=>b.id===branch)?.name??'';
 return title('إعدادات الفرع','الإعدادات هنا تخص الفرع المحدد فقط. تغيير الحد لا يغيّر فاتورة سبق تسجيلها.')+
 '<section class="surface panelpad erp-policy"><h2>سياسة خصم المبيعات</h2><p class="muted">الفرع: '+e(branchName)+' · الحد الحالي '+e(pct(maxBps()))+'</p>'+
 '<form id="policy-form" class="erp-fields"><label class="form" for="policy-bps">أقصى خصم مسموح (%)<input id="policy-bps" name="maxPercent" type="text" inputmode="decimal" maxlength="7" dir="ltr" value="'+e(maxBps()/100)+'" aria-describedby="policy-help" required></label>'+
 '<button class="btn lime" type="submit">حفظ إعدادات الخصم</button></form><p class="muted" id="policy-help">اكتب نسبة من ٠ إلى ١٠٠ بمنزلتين عشريتين كحد أقصى. صفر يمنع الخصم.</p></section>';
}
function sales(){
 vehicle=ctx.vehicles.some(x=>x.id===vehicle)?vehicle:ctx.vehicles[0]?.id||'';
 customer=ctx.customers.some(x=>x.id===customer)?customer:ctx.customers[0]?.id||'';
 const picks=ctx.products,rows=[...draft.values()],calc=invoiceTotals();
 const lineQty=p=>rows.filter(x=>x.product===p.id).reduce((total,x)=>total+x.quantity*(x.unit==='carton'?p.boxes:1),0);
 return title('بيع التوزيع','اختار العميل والسيارة، ثم أضف الأصناف وراجع صافي الفاتورة.')+
 '<div class="twocol register-layout erp-sale-layout"><div class="register-catalog"><section class="surface panelpad erp-sale-context"><h2>بيانات البيع</h2><div class="erp-fields">'+
 select('السيارة','vehicle',ctx.vehicles.map(v=>[v.id,v.label]),vehicle)+select('العميل','customer',ctx.customers.map(c=>[c.id,c.name]),customer)+
 select('نوع البيع','channel',[['wholesale','جملة'],['retail','تجزئة']],channel)+select('الوحدة','unit',[['carton','كرتونة'],['box','علبة']],unit)+
 '</div></section><div class="erp-catalog-heading"><h2>الأصناف</h2><span class="muted">'+n(picks.length)+' صنف</span></div><div class="product-grid register-menu erp-catalog">'+picks.map(p=>{
  const val=price(p.id,unit),amount=stock(p.id)-lineQty(p),on=val!=null&&amount>=(unit==='carton'?p.boxes:1);
  return '<article class="pos-product-frame"><button class="product" data-act="add" data-value="'+e(p.id)+'" type="button" '+(on?'':'disabled')+'><span class="thumb" aria-hidden="true">▣</span><span class="pos-product-copy"><strong>'+e(p.name)+'</strong><small>'+e(p.sku)+' · متاح '+n(Math.max(0,amount))+' علبة</small></span><span class="numeric">'+e(val==null?'بدون سعر':money(val))+'</span><span class="pos-add" aria-hidden="true">+</span></button></article>';
 }).join('')+'</div></div><section class="surface panelpad ticket erp-sale-ticket"><h2>مسودة الفاتورة</h2><div id="sale-lines">'+(rows.length?rows.map(x=>'<div class="erp-draft-row"><span><b>'+e(picks.find(p=>p.id===x.product)?.name)+'</b><br><small>'+e(x.unit==='carton'?'كرتونة':'علبة')+'</small></span><span class="row">'+button('−','minus',x.product+':'+x.unit)+'<b>'+n(x.quantity)+'</b>'+button('+','plus',x.product+':'+x.unit)+'</span></div>').join(''):'<p class="empty">اختار صنفًا لإضافته للفاتورة.</p>')+
 '</div><div class="erp-discount-panel"><label class="form">نسبة الخصم (%)<input id="sale-discount" type="text" inputmode="decimal" maxlength="7" dir="ltr" value="'+e(discountText)+'" placeholder="0" '+(maxBps()===0?'disabled':'')+' aria-invalid="'+!calc.valid+'" aria-describedby="discount-cap discount-warning"></label>'+
 '<p class="muted" id="discount-cap">حد الخصم لهذا الفرع '+e(pct(maxBps()))+'</p><p id="discount-warning" role="alert" '+(calc.valid?'hidden':'')+'>اكتب نسبة صحيحة لا تتجاوز الحد المسموح.</p></div>'+
 '<dl class="summary erp-sale-summary"><dt>الإجمالي قبل الخصم</dt><dd>'+e(calc.gross==null?'—':money(calc.gross))+'</dd><dt>الخصم</dt><dd id="sale-discount-value">'+e(calc.discount==null?'—':money(calc.discount))+'</dd><dt class="total">الصافي</dt><dd class="total" id="sale-net">'+e(calc.net==null?'—':money(calc.net))+'</dd></dl>'+
 '<button class="btn lime erp-post-sale" type="button" data-act="post-invoice" '+(rows.length&&vehicle&&customer&&calc.net!=null?'':'disabled')+'>تسجيل فاتورة الاختبار</button></section></div>';
}
function collect(){
 const due=ctx.invoices.filter(r=>r.due>0);
 return title('تحصيل العميل','التحصيل يقلل المديونية ويزيد النقد مع المندوب، ولا يضيفه لخزنة الفرع تلقائيًا.')+
 '<section class="surface panelpad"><form id="collect-form" class="erp-record">'+select('الفاتورة','invoice',due.map(r=>[r.id,r.customer+' · '+r.id.slice(0,8)+' · المتبقي '+money(r.due)]))+
 input('المبلغ بالجنيه','amount','number','min=".01" step=".01" max="1000000000"')+(due.length?'<button class="btn lime" type="submit">تسجيل التحصيل</button>':'<p class="empty">مافيش فواتير عليها رصيد في العرض.</p>')+'</form></section>';
}
function treasury(){
 const reps=ctx.representatives.filter(r=>r.held>0);
 return title('توريد الخزنة','تسجيل المبلغ المستلم من المندوب فقط. لا يكرر البيع أو التحصيل.')+
 '<section class="surface panelpad"><form id="remit-form" class="erp-record">'+select('المندوب','rep',reps.map(r=>[r.login,r.label+' · '+money(r.held)]))+
 input('المبلغ بالجنيه','amount','number','min=".01" step=".01" max="1000000000"')+(reps.length?'<button class="btn lime" type="submit">تسجيل التوريد</button>':'<p class="empty">مافيش نقد مع المناديب في العرض.</p>')+'</form></section>';
}
const moveLabels={transfer_ship:'صرف إلى مخزن آخر',transfer_receive:'استلام إذن صرف',van_load:'تحميل سيارة',van_return:'رد من سيارة'};
const historyLabels={...moveLabels,factory_receive:'استلام سابق من المصنع'};
let warehouseData=null,warehouseRequest=null,warehouseIssue='';
let moveDraft={kind:'transfer_ship'};
function resetWarehouse(){warehouseData=null;warehouseRequest=null;warehouseIssue='';moveDraft={kind:'transfer_ship'};}
async function getWarehouse(){
 const activeBranch=branch, key={};
 warehouseRequest=key;
 try{const data=await api('/api/erp/warehouse?branch='+encodeURIComponent(activeBranch));
  if(warehouseRequest===key&&branch===activeBranch)warehouseData=data;
 }catch(error){if(warehouseRequest===key&&branch===activeBranch){warehouseIssue=error.message;guard(error);}}
 finally{if(warehouseRequest===key){warehouseRequest=null;if(view==='warehouse')render();}}
}
function warehouse(){
 const header=title('مخزن الفرع','صرف واستلام بين مخزن المصنع والفروع، وتحميل السيارات وردّ الباقي. الحركات دي منفصلة عن المبيعات.');
 if(warehouseIssue)return header+'<section class="surface panelpad"><p>'+e(warehouseIssue)+'</p>'+button('أعد المحاولة','retry-warehouse')+'</section>';
 if(!warehouseData){if(!warehouseRequest) void getWarehouse();return header+'<p class="surface panelpad" role="status">بنحمّل رصيد المخزن…</p>';}
 const {lots,vehicles,vanStock,recent,transfers,destinations}=warehouseData,{kind}=moveDraft;
 const van=moveDraft['stock-van']||vehicles[0]?.id||'';
 const available=lot=>kind==='van_return'?vanStock.find(s=>s.vehicle===van&&s.lot===lot.id)?.boxes??0:lot.boxes;
 const eligible=lots.filter(l=>kind==='van_return'?available(l)>0:l.loadable&&l.boxes>0);
 const pick=eligible.find(l=>l.id===moveDraft['stock-lot'])||eligible[0];
 const isShip=kind==='transfer_ship',isReceipt=kind==='transfer_receive';
 const incoming=transfers.filter(t=>t.incoming&&t.pending);
 const receipt=incoming.find(t=>t.id===moveDraft['stock-transfer'])||incoming[0];
 const lotById=new Map(lots.map(l=>[l.id,l])),vehicleById=new Map(vehicles.map(v=>[v.id,v]));
 const quantity=isReceipt?receipt?.remaining_boxes:available(pick||{});
 const canPost=isReceipt?!!receipt:!!pick&&(isShip?destinations.length>0:!!van);
 return header+'<section class="surface panelpad"><form id="warehouse-form" class="erp-fields">'+
 select('الحركة','kind',Object.entries(moveLabels),kind)+
 (isReceipt?select('إذن الصرف الوارد','stock-transfer',incoming.map(t=>[t.id,t.reference+' · '+t.source+' · '+t.lot+' · متبقي '+n(t.remaining_boxes)]),receipt?.id)
 :isShip?select('المخزن المستلم','destination',destinations.map(d=>[d.id,d.name]),moveDraft.destination)+
 '<label class="form">رقم إذن الصرف<input name="reference" maxlength="80" required value="'+e(moveDraft.reference||'')+'"></label>'
 :select('السيارة','stock-van',vehicles.map(v=>[v.id,v.label]),van))+
 (isReceipt?'':select('الصنف والتشغيلة','stock-lot',eligible.map(l=>[l.id,l.name+' · '+l.code+' · '+l.expires+' · متاح '+n(available(l))]),pick?.id))+
 '<label class="form">الكمية الفعلية بالعلبة<input name="boxes" type="number" min="1" step="1" max="'+Math.min(9999999,quantity||0)+'" required value="'+e(moveDraft.boxes||'')+'"></label>'+
 (canPost?'<button class="btn lime" type="submit">تسجيل حركة الاختبار</button>':'<p class="empty">'+(isReceipt?'مافيش أذون واردة معلقة.':'مافيش مخزن أو تشغيلات متاحة للحركة دي.')+'</p>')+'</form></section>'+
 '<section class="surface panelpad"><h2>أذون الصرف والاستلام</h2><p class="muted">لو الكمية المستلمة أقل، الباقي يفضل في الطريق ومش بيتضاف للرصيد.</p>'+
 (transfers.length?table(['الإذن','المرسل','المستلم','التشغيلة','المصروف','المستلم','في الطريق','الحالة'],transfers.map(t=>[t.reference,t.source,t.target,t.lot,n(t.shipped_boxes),n(t.received_boxes),n(t.remaining_boxes),t.pending?(t.received_boxes?'استلام جزئي':'في الطريق'):'استُلم بالكامل'])):'<p class="empty">مافيش أذون مسجلة.</p>')+'</section>'+
 '<section class="surface panelpad"><h2>رصيد المخزن بالتشغيلة</h2>'+
 (lots.some(l=>l.boxes>0)?table(['الصنف','التشغيلة','الصلاحية','الرصيد بالعلبة','الحالة'],lots.filter(l=>l.boxes>0).map(l=>[l.name,l.code,l.expires,n(l.boxes),l.loadable?'متاح للتحميل':'غير متاح للتحميل'])):'<p class="empty">مفيش رصيد مسجل للمخزن.</p>')+'</section>'+
 '<section class="surface panelpad"><h2>عهدة السيارات بالتشغيلة</h2>'+
 (vanStock.length?table(['السيارة','الصنف','التشغيلة','العلب'],vanStock.map(s=>[vehicleById.get(s.vehicle)?.label,lotById.get(s.lot)?.name,lotById.get(s.lot)?.code,n(s.boxes)])):'<p class="empty">مفيش أرصدة مسجلة للسيارات.</p>')+'</section>'+
 '<section class="surface panelpad"><h2>آخر ٣٠ حركة تحميل أو رد</h2>'+
 (recent.length?table(['الحركة','التشغيلة','الإذن أو السيارة','العلب','وقت التسجيل'],recent.map(m=>[historyLabels[m.direction],m.code,m.reference||m.vehicle,n(m.boxes),new Date(m.recorded_at).toLocaleString('ar-EG',{timeZone:'Africa/Cairo'})])):'<p class="empty">مفيش حركات مسجلة.</p>')+'</section>';
}

let openingText='',openingReport=null,openingList=null,openingDetail=null,openingLoading=false,openingError='',openingRequest=null;
const reason={row:'صف غير صالح',vehicle:'اسم السيارة غير مطابق أو مكرر في الفرع',sku:'الصنف غير معروف',boxes:'عدد العلب غير صالح',expiry:'تاريخ الصلاحية ناقص أو غير صالح',expired:'التشغيلة منتهية',lot:'رقم التشغيلة غير صالح',lot_conflict:'التشغيلة غير مطابقة أو لم يُفرج عنها',existing_stock:'التشغيلة لها رصيد أو افتتاح سابق في نفس الموقع',duplicate:'التشغيلة مكررة لنفس الموقع'};
const openingStates={pending:'بانتظار الاعتماد',posted:'مُرحّل',rejected:'ملغي'};
function resetOpening(){
 openingText='';openingReport=null;openingList=null;openingDetail=null;openingError='';openingLoading=false;openingRequest=null;
}
async function openingLoad(id=''){
 const token={};const current=branch;openingRequest=token;openingLoading=true;openingError='';
 const path='/api/erp/opening/batches?'+new URLSearchParams({branch:current,...(id?{batch:id}:{})});
 try{
  const data=await api(path);
  if(openingRequest===token&&current===branch){if(id)openingDetail=data;else openingList=data;}
 }catch(error){if(openingRequest===token){openingError=error.message;guard(error);}}
 finally{if(openingRequest===token){openingRequest=null;openingLoading=false;if(view==='opening')render();}}
}
function openingRows(rows,showState=true){
 return table(['الصف','الموقع','الصنف','التشغيلة','الصلاحية','العلب',...(showState?['حالة المراجعة']:[])],rows.map(r=>[
  r.row,r.place==='warehouse'?'مخزن الفرع':r.vehicle,r.product||r.sku,r.lot,r.expiry,r.boxes??'—',
  ...(showState?[r.errors.length?r.errors.map(x=>reason[x]||x).join('، '):r.lotId?'جاهز للمراجعة':'التشغيلة لم تُسجّل بعد']:[])
 ]));
}
function opening(){
 if(!openingList&&!openingLoading&&!openingError)void openingLoad();
 const lists=openingList?.batches||[];
 const dates=x=>new Date(x).toLocaleString('ar-EG',{timeZone:'Africa/Cairo'});
 const listing=openingDetail?'<div class="erp-links">'+button('العودة للطلبات','opening-back')+'</div><h2>طلب '+e(openingDetail.id.slice(0,8))+'</h2><p>'+e(openingStates[openingDetail.state])+' · '+e(openingDetail.preparedBy)+' · '+n(openingDetail.boxes)+' علبة</p>'+
  openingRows(openingDetail.rows,false)+
  (openingDetail.state==='pending'?'<div class="row erp-links">'+(openingDetail.canApprove?button('اعتماد وترحيل الرصيد','opening-approve',openingDetail.id,'lime'):'<p class="muted">الاعتماد لمدير آخر في نفس الفرع وقبل بدء حركة المخزون.</p>')+button('إلغاء الطلب بدون ترحيل','opening-reject',openingDetail.id)+'</div>':'')+
  (openingDetail.decidedBy?'<p class="muted">آخر قرار: '+e(openingDetail.decidedBy)+' · '+e(dates(openingDetail.decidedAt))+'</p>':''):
  '<h2>طلبات الأرصدة</h2>'+(lists.length?'<ul class="erp-opening-list">'+lists.map(b=>'<li><span><b>'+e(openingStates[b.state])+'</b> · '+n(b.rowCount)+' صف · '+n(b.boxes)+' علبة <small>'+e(dates(b.preparedAt))+' · '+e(b.preparedBy)+'</small></span>'+button('فتح الطلب','opening-view',b.id)+'</li>').join('')+'</ul>':'<p class="empty">مافيش طلبات محفوظة للفرع.</p>');
 return title('أرصدة بداية المخزن والسيارات','المعاينة لا تغيّر الرصيد. بعد إرسال الطلب لازم مدير آخر من نفس الفرع يراجعه ويعتمده.')+
 '<section class="surface panelpad erp-report-block"><h2>مراجعة ملف الجرد</h2><form class="erp-opening" id="opening-form">'+
 '<p class="muted">اختار نموذج الجرد الفعلي بالتشغيلة وتاريخ الصلاحية. استخدم @WAREHOUSE للمخزن أو اسم السيارة المطابق للنظام. الملف بحد أقصى ١٠٠ صف في الدفعة.</p>'+
 '<div class="row erp-links"><a class="btn" href="/erp/opening-template.csv" download>تحميل النموذج</a><label>اختيار CSV <input name="csv" id="open-file" type="file" accept=".csv,text/csv"></label></div>'+
 '<label class="form">محتوى النموذج<textarea id="open-text" name="rows" maxlength="20000" required>'+e(openingText)+'</textarea></label><button class="btn lime" type="submit">راجع الأرصدة</button></form>'+
 (openingList?.started?'<p class="muted">الفرع بدأ بالفعل حركة مخزون؛ الأرصدة الجديدة تحتاج تسوية جرد وليست رصيد افتتاحي.</p>':'')+
 (openingReport?'<h2>نتيجة المعاينة</h2><p>'+n(openingReport.valid)+' صف صالح للمعاينة، منها '+n(openingReport.ready)+' صف بتشغيلات مسجّلة. لم يُرحّل شيء.</p>'+
 openingRows(openingReport.rows)+(openingReport.canSubmit?'<div class="erp-links">'+button('إرسال لمراجعة مدير آخر','opening-submit','','lime')+'</div>':''):'')+'</section>'+
 '<section class="surface panelpad erp-report-block">'+(openingError?'<p>'+e(openingError)+'</p>'+button('تحديث الطلبات','opening-back'):'')+(openingLoading?'<p role="status">بنحمّل الطلبات…</p>':listing)+'</section>';
}
async function openingAction(act,value){
 if(act==='opening-view')return openingLoad(value);
 if(act==='opening-back'){openingDetail=null;return openingLoad();}
 if(act==='opening-submit'){
  if(!openingReport?.canSubmit||by('open-text')?.value!==openingText)return;
  await post('opening_submit',{rows:csvRows(openingText)},'الطلب اتبعت لمدير آخر. لسه ما اترحّلش رصيد.');
 }else if(act==='opening-approve'){
  if(!openingDetail?.canApprove||openingDetail.id!==value)return;
  // No automatic approval: the reviewer must opt in on the visible, itemized batch.
  await post('opening_approve',{batch:value},'تم اعتماد الرصيد وترحيله للمخزن أو السيارة.');
 }else if(act==='opening-reject'){
  if(openingDetail?.state!=='pending'||openingDetail.id!==value)return;
  await post('opening_reject',{batch:value},'اتلغى طلب الرصيد بدون ترحيل.');
 }
 openingDetail=null;await openingLoad();
}
function csvRows(text){
 const lines=text.replace(/^\uFEFF/,'').trim().split(/\r?\n/).filter(x=>x.trim());
 const delim=lines[0]?.includes('\t')?'\t':',';
 const keys=['vehicle','sku','lot','expiry','box_count'];
 if(lines[0]?.split(delim).map(x=>x.trim()).join(',')!==keys.join(',')||lines.length<2||lines.length>101)throw Error('استخدم عناوين النموذج، وحد أقصى ١٠٠ صف.');
 return lines.slice(1).map(line=>{const cells=line.split(delim).map(x=>x.trim());if(cells.length!==5||cells.some(c=>c.length>100||c.includes('"')))throw Error('كل سطر لازم يحتوي خمس خانات بدون فواصل داخل الخانة.');return Object.fromEntries(keys.map((k,i)=>[k,cells[i]]));});
}
function guard(error){message(error.message);if(error.status===401)auth(false);}
async function post(action,input,success){
 if(busy)return;
 const debug=JSON.stringify([branch,action,input]);
 if(!pending||pending.debug!==debug)pending={debug,key:crypto.randomUUID()};
 busy=true;render();
 try{await api('/api/erp',{branch,action,input,key:pending.key});pending=null;reports.clear();if(action==='invoice'){draft.clear();discountText='';warehouseData=null;}if(action.startsWith('opening_')){openingReport=null;openingText='';warehouseData=null;}if(Object.hasOwn(moveLabels,action)){warehouseData=null;moveDraft={kind:action};}message(success);await load(branch);}
 catch(error){if(error.status>=400&&error.status<500)pending=null;guard(error);}
 finally{busy=false;render();}
}
by('login').onsubmit=async evt=>{evt.preventDefault();const b=evt.submitter;b.disabled=true;try{await api('/api/session',Object.fromEntries(new FormData(evt.target)));evt.target.reset();message('');await load('');}catch(err){guard(err);}finally{b.disabled=false;}};
by('logout').onclick=async()=>{try{await api('/api/sign-out',{});auth(false);message('تم تسجيل الخروج.');}catch(err){guard(err);}};
by('branch').onchange=async()=>{
 if(busy){by('branch').value=branch;return;}
 const next=by('branch').value;busy=true;by('branch').disabled=true;resetOpening();message('');render();
 try{await load(next);}catch(err){by('branch').value=branch;guard(err);}finally{busy=false;by('branch').disabled=false;render();}
};
scene.addEventListener('input',evt=>{if(evt.target.id==='sale-discount'){discountText=evt.target.value;updateInvoiceTotals();}
 if(evt.target.id==='open-text'){openingText=evt.target.value;openingReport=null;const send=scene.querySelector('[data-act="opening-submit"]');if(send)send.disabled=true;}
});
scene.addEventListener('change',evt=>{if(reports.change(evt.target)||excel.change(evt.target))return;const {id,value}=evt.target;
 if(evt.target.form?.id==='warehouse-form'){moveDraft=Object.fromEntries(new FormData(evt.target.form));if(id==='kind'||id==='stock-van')delete moveDraft['stock-lot'];if(['kind','stock-van','stock-lot','stock-transfer'].includes(id)){delete moveDraft.boxes;render();}return;}
 if(id==='vehicle')vehicle=value;else if(id==='customer')customer=value;else if(id==='channel')channel=value;else if(id==='unit')unit=value;
 else if(id==='open-file'){const f=evt.target.files[0];if(f?.size>20000){message('الملف أكبر من الحد المسموح.');return;}if(f){const uploadBranch=branch;void f.text().then(text=>{if(branch===uploadBranch&&view==='opening'){openingText=text;openingReport=null;render();}}).catch(guard);}return;}
 else return;render();
});
scene.addEventListener('click',evt=>{const b=evt.target.closest('[data-act]');if(!b||busy||!ctx)return;
 const {act,value}=b.dataset;
 if(act.startsWith('opening-')){void openingAction(act,value).catch(guard);return;}
 if(act==='excel-reset'){excel.reset();render();return;}
 if(act==='retry-dashboard'){reports.clear();render();return;}
 if(act==='retry-warehouse'){warehouseIssue='';render();return;}
 if(act==='post-invoice'){const totals=invoiceTotals();if(!totals.valid||!draft.size)return;void post('invoice',{vehicle,customer,channel,discountBps:totals.rate,lines:[...draft.values()]},'اتسجلت الفاتورة بالصافي واتخصمت الكمية من عهدة السيارة.');return;}
 const [product,u]=act==='add'?[value,unit]:value.split(':');
 const selected=ctx.products.find(p=>p.id===product);
 if(!selected)return;
 if(act!=='minus'){const taken=[...draft.values()].filter(x=>x.product===product).reduce((t,x)=>t+x.quantity*(x.unit==='carton'?selected.boxes:1),0);if(taken+(u==='carton'?selected.boxes:1)>stock(product)){message('الكمية المطلوبة أكبر من المتاح في السيارة.');return;}}
 const key=product+':'+u,count=(draft.get(key)?.quantity||0)+(act==='minus'?-1:1);
 if(count>0)draft.set(key,{product,unit:u,quantity:Math.min(count,1000)});else draft.delete(key);
 render();
});
scene.addEventListener('submit',async evt=>{
 evt.preventDefault();if(busy||!ctx)return;const form=evt.target;if(['reports-filter','expense-form','account-form'].includes(form.id)){void reports.submit(form,ctx,evt.submitter);return;}const data=Object.fromEntries(new FormData(form));
 if(form.id==='policy-form'){
  const maxDiscountBps=bps(data.maxPercent);
  if(maxDiscountBps===null){message('اكتب نسبة صحيحة من صفر إلى ١٠٠ وبمنزلتين عشريتين كحد أقصى.');return;}
  void post('discount_policy',{maxDiscountBps},'اتحفظ حد الخصم للفرع المحدد.');
 }else if(form.id==='collect-form'||form.id==='remit-form'){
  const amountCents=Math.round(Number(data.amount)*100);
  if(form.id==='collect-form')void post('collect',{invoice:data.invoice,amountCents},'اتسجل تحصيل العميل، ولسه منفصل عن خزنة الفرع.');
  else void post('remit',{rep:data.rep,amountCents},'اتسجل توريد المندوب لخزنة الفرع.');
 }else if(form.id==='warehouse-form'){
  moveDraft=data;
  const boxes=Number(data.boxes),lot=data['stock-lot'];
  const input=data.kind==='transfer_receive'?{transfer:data['stock-transfer'],boxes}:data.kind==='transfer_ship'?{lot,boxes,destination:data.destination,reference:data.reference}:{lot,boxes,vehicle:data['stock-van']};
  void post(data.kind,input,'اتسجلت حركة المخزن في بيئة الاختبار.');
 }else if(form.id==='opening-form'){
  openingText=data.rows;openingReport=null;
  busy=true;render();
  try{const rows=csvRows(openingText);openingReport=await api('/api/erp/opening',{branch,rows});message('المراجعة تمت من غير ترحيل أي رصيد.');}
  catch(err){guard(err);}finally{busy=false;render();}
 }
});
window.addEventListener('hashchange',()=>{message('');if(location.hash==='#warehouse'){warehouseData=null;warehouseIssue='';}if(Object.hasOwn(sections,location.hash.slice(1))&&view!==location.hash.slice(1))reports.clear();render();});
void load('').catch(err=>{if(err.status===401)auth(false);else guard(err);});
