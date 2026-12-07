import {branches,products,vehicles,customers,label,day,offset,sum,onHand,vanLoc,saleTotal,saleDue,refundDue,unitPrice,available,repCash,cashBalance,branchStockSummary,reportPeriod} from './ops.mjs';
const $=id=>document.getElementById(id), esc=t=>String(t??'').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
const fmt=new Intl.NumberFormat('ar-EG'),money=new Intl.NumberFormat('ar-EG',{style:'currency',currency:'EGP',maximumFractionDigits:2});
const n=x=>fmt.format(x),m=x=>money.format(x/100),dates=x=>esc(x),id=x=>'<bdi class="id">'+esc(x)+'</bdi>';
const nav=[['overview','مبيعات الفروع','M3 12h8V3H3z M15 3h6v6h-6z M15 13h6v8h-6z M3 16h8v5H3z'],['operations','تشغيل المخازن','M2 20h20M4 18V9l8-5 8 5v9M9 18v-6h6v6'],['factory','الإنتاج','M3 21V9l6 4V8l6 5V3h4l2 18z M7 17h2m3 0h2m3 0h2'],['stock','المخزون','M3 7l9-4 9 4v10l-9 4-9-4z M3 7l9 4 9-4M12 11v10'],['transfers','التحويلات','M3 8h17l-4-4m4 4-4 4M21 16H4l4-4m-4 4 4 4'],['fleet','الأسطول','M2 7h13v10H2z M15 11h4l3 3v3h-7z M5 19h2m11 0h2'],['sales','بيع وتحصيل','M5 3h14v18l-3-2-4 2-4-2-3 2z M8 8h8m-8 4h8m-8 4h4'],['cash','الخزنة والإقفال','M3 6h18v13H3zM3 10h18M15 14h3'],['counts','الجرد','M6 4h12v17H6z M9 8h6m-6 4h6m-6 4h6'],['returns','المرتجعات','M8 5H4v4M4 9a8 8 0 1 1 0 6M12 8v5l3 2']];
const names={produce:'تسجيل تشغيلة',transfer:'إرسال تحويل من المصنع',receive:'استلام التحويل',load:'تحميل سيارة',unload:'رد عهدة السيارة',sale:'تسجيل بيع مندوب',collect:'تسجيل تحصيل',return:'تسجيل مرتجع',deposit:'توريد مندوب إلى الخزنة',cashOut:'تسجيل منصرف من الخزنة',count:'تسجيل جرد صنف',close:'إقفال يوم الموقع'};
const storage=(key,f)=>{try{return JSON.parse(localStorage.getItem(key))??f;}catch{return f;}};
let s=null, revision=0, branch='',view='overview',command=null,ref=null,timer,from=day(),to=day(),salesFrom=day(),salesTo=day(),pending=null,busy=false,authGen=0;
const keep=(key,x)=>{try{localStorage.setItem(key,JSON.stringify(x));return true;}catch{return false;}};
const loc=x=>x.startsWith('van:')?label(vehicles,x.slice(4)):x.startsWith('hold:')?'حجز · '+label(branches,x.slice(5)):label(branches,x);
const scope=b=>!branch||b===branch, branchOf=x=>x.startsWith('van:')?vehicles.find(v=>v[0]===x.slice(4))?.[2]:x.startsWith('hold:')?x.slice(5):x;
const lot=x=>s.lots.find(l=>l.id===x);
const icon=d=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="'+d+'"/></svg>';
const pill=(text,color='')=>'<span class="pill '+color+'">'+esc(text)+'</span>';
const action=(text,k,ref='',primary=false)=>'<button type="button" data-op="'+esc(k)+'" data-ref="'+esc(ref)+'"'+(primary?' class="primary"':'')+'>'+esc(text)+'</button>';
const empty=t=>'<p class="empty">'+esc(t)+'</p>';
const table=(head,rows,none='مفيش سجلات في النطاق ده.')=>rows.length?'<div class="table-wrap" tabindex="0" role="region" aria-label="جدول البيانات"><table><thead><tr>'+head.map(x=>'<th scope="col">'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':empty(none);
const paper=(title,body)=>'<section class="paper"><h2>'+esc(title)+'</h2>'+body+'</section>';
const page=(title,sub,actions='')=>'<div class="page-title"><div><h1>'+esc(title)+'</h1><p>'+esc(sub)+'</p></div><div class="actions">'+actions+'</div></div>';
const card=(v,title,sub,ic)=>'<article class="metric"><strong aria-hidden="true">'+ic+'</strong><span>'+esc(title)+'</span><b>'+esc(v)+'</b><small>'+esc(sub)+'</small></article>';
const stockRows=()=>s.stock.filter(r=>r.qty>0&&scope(branchOf(r.loc)));
const shippable=t=>scope(t.to)||branch==='factory';
const transferStatus=t=>t.status==='received'?pill('مستلم'):t.status==='quarantine'?pill('استلام بالحجز','red'):pill('قيد النقل','amber');
const branchStock=b=>sum(s.stock.filter(r=>r.loc===b&&lot(r.lot).exp>=day()),r=>r.qty);
const vehicleStock=v=>sum(s.stock.filter(r=>r.loc===vanLoc(v)&&lot(r.lot).exp>=day()),r=>r.qty);
const liveSales=()=>s.sales.filter(o=>scope(o.branch));
const cashCategories={fuel:'وقود',maintenance:'صيانة',road:'طرق ونقل',other:'مصروف آخر',factory:'نقد مرسل للمصنع'};
const branchChoice=()=>branch||'cairo';
const sections={
 overview(){
  const pool=branches.filter(b=>branch?b[0]===branch:b[0]!=='factory');
  let collection;
  try{collection=pool.map(b=>{const key=b[0],os=s.sales.filter(o=>o.branch===key),r=reportPeriod(s,key,salesFrom,salesTo);
    return {key,name:b[1],province:b[2],...r,count:os.filter(o=>day(o.at)>=salesFrom&&day(o.at)<=salesTo).length,outstanding:sum(os,saleDue)};});}catch{}
  const range='<div class="period"><label>من <input id="sales-from" type="date" value="'+esc(salesFrom)+'"></label><label>إلى <input id="sales-to" type="date" value="'+esc(salesTo)+'"></label></div>';
  const hero='<section class="hero"><div><span class="eyebrow">● إدارة مبيعات الفروع · بيانات تجريبية</span><h1>مبيعات الفروع والتحصيل</h1><p>تابع أداء المحافظات. شحنات المخازن وحركات الاستلام ليست مبيعات.</p></div><a class="hero-link" href="#sales">سجل بيع المناديب ←</a></section>';
  const title=branch?label(branches,branch):'الفروع البيعية · بدون تحويلات';
  if(!collection)return hero+paper(title,range+empty('راجع تاريخ البداية والنهاية.'));
  const metrics=card(m(sum(collection,r=>r.net)),'صافي مبيعات الفترة','بعد المرتجعات المسجلة في الفترة','▥')+card(n(sum(collection,r=>r.count)),'فواتير بيع الفترة','فواتير العملاء فقط','▤')+card(m(sum(collection,r=>r.collections)),'تحصيل العملاء خلال الفترة','بناءً على تاريخ الإيصال','✓')+card(m(sum(collection,r=>r.outstanding)),'مديونية العملاء الحالية','رصيد قائم خارج فلتر الفترة','◷');
  const rows=collection.map(r=>['<b>'+esc(r.name)+'</b><br><small>'+esc(r.province)+'</small>',n(r.count),m(r.gross),m(r.credits),'<b>'+m(r.net)+'</b>',m(r.collections),m(r.outstanding),'<button type="button" data-sales-branch="'+esc(r.key)+'">عرض الفرع</button>']);
  return hero+'<div class="metrics">'+metrics+'</div>'+paper(title,range+table(['الفرع','فواتير','إجمالي البيع','المرتجعات','صافي البيع','التحصيل خلال الفترة','مديونية حالية','التفاصيل'],rows))+
    paper('أعمال منفصلة','<div class="track"><a href="#transfers"><i>↔</i><span>تحويلات المخازن <small>· إذن الشحن والاستلام فقط</small></span></a><a href="#cash"><i>◈</i><span>الخزنة والإقفال <small>· التوريد النقدي والمصروفات</small></span></a></div>');
 },
 operations(){
  const ds=stockRows(), vans=vehicles.filter(v=>scope(v[2])),sales=liveSales(), soon=ds.filter(r=>!r.loc.startsWith('hold:')&&lot(r.lot).exp>=day()&&lot(r.lot).exp<=offset(30));
  const moving=s.transfers.filter(t=>t.status==='sent'&&shippable(t));
  const stats=card(n(sum(ds.filter(r=>!r.loc.startsWith('hold:')&&lot(r.lot).exp>=day()),r=>r.qty)),'كرتونة متاحة','المخازن وعهد السيارات','▤')+card(n(sum(moving,t=>t.qty)),'كرتونة في الطريق','تظهر عند الفرع بعد الاستلام','⇆')+card(n(vans.length),'سيارات توزيع ونقل','المصنع والفروع','▰')+card(m(sum(sales,saleDue)),'متبقي تحصيل','بعد التحصيل والمرتجعات','◈')+card(n(sum(soon,r=>r.qty)),'كرتونة تقترب من الانتهاء','خلال ٣٠ يومًا','◷');
  const locations=branches.filter(b=>scope(b[0])).map(b=>['<b>'+esc(b[1])+'</b><br><small>'+esc(b[2])+'</small>',n(branchStock(b[0])),n(vehicles.filter(v=>v[2]===b[0]).length)]);
  const recent=s.transfers.filter(shippable).slice(0,4).map(t=>[id(t.id),esc(label(branches,t.to)),n(t.qty),transferStatus(t)]);
  return '<section class="hero"><div><span class="eyebrow">● معاينة خاصة · بيانات افتراضية</span><h1>من خط الإنتاج إلى رف التاجر</h1><p>مصنع بسكويت، فروع بالمحافظات، ومناديب بعهدة سيارة وتتبع لكل تشغيلة.</p></div>'+action('＋ تسجيل تشغيلة','produce','',true)+'</section><div class="metrics">'+stats+'</div><div class="grid">'+paper('شبكة المصنع والفروع',table(['الموقع','رصيد المخزن الصالح','السيارات'],locations))+paper('حركة التحويلات',table(['التحويل','إلى','كرتونة','الحالة'],recent))+'</div><div class="grid">'+paper('مسار التشغيل','<div class="track"><a href="#factory"><i>١</i> تسجيل تشغيلة وتاريخ صلاحية</a><a href="#transfers"><i>٢</i> شحن من المصنع واستلام الفرع</a><a href="#fleet"><i>٣</i> تحميل السيارة ورد المتبقي</a><a href="#sales"><i>٤</i> بيع المندوب وتحصيل العميل</a><a href="#cash"><i>٥</i> توريد النقد للخزنة وإقفال الموقع</a></div>')+paper('تنبيه الصلاحية',soon.length?'<div>'+soon.slice(0,5).map(r=>'<div class="list-row"><span>'+esc(label(products,lot(r.lot).product))+' <small>· '+esc(loc(r.loc))+'</small></span>'+pill(n(r.qty)+' · '+lot(r.lot).exp,'amber')+'</div>').join('')+'</div>':empty('مفيش تشغيلات تقترب من الانتهاء في النطاق.'))+'</div>';
 },
 factory(){
  return page('إنتاج المصنع','الإنتاج يضيف الكمية إلى مخزن المصنع ويربطها برقم التشغيلة.',action('＋ تسجيل تشغيلة','produce','',true))+paper('التشغيلات المسجلة · المصنع',table(['التشغيلة','المنتج','الإنتاج','الصلاحية','الإنتاج بالكرتونة','الباقي بالمصنع'],s.lots.map(l=>[id(l.id),esc(label(products,l.product)),dates(l.mfg),dates(l.exp),n(l.qty),n(onHand(s,l.id,'factory'))])));
 },
 stock(){
  return page('مخزون المواقع والتشغيلات','رصيد كل تشغيلة في المصنع والفروع والسيارات والحجز.')+paper('الأرصدة الحالية',table(['الموقع','التشغيلة','المنتج','الصلاحية','كرتونة','الحالة'],stockRows().sort((a,b)=>lot(a.lot).exp.localeCompare(lot(b.lot).exp)).map(r=>{const l=lot(r.lot);return [esc(loc(r.loc)),id(r.lot),esc(label(products,l.product)),dates(l.exp),n(r.qty),r.loc.startsWith('hold:')?pill('محجوز','red'):l.exp<day()?pill('منتهي','red'):l.exp<=offset(30)?pill('قرب الانتهاء','amber'):pill('متاح')];})));
 },
 transfers(){
  return page('تحويلات المصنع للفروع','الكمية تخرج من المصنع عند الشحن وتدخل الفرع عند الاستلام.',action('＋ شحن فرع','transfer','',true))+paper('الشحنات وحالة الاستلام',table(['التحويل','إلى فرع','سيارة المصنع','التشغيلة','كرتونة','الحالة','الإجراء'],s.transfers.filter(shippable).map(t=>[id(t.id),esc(label(branches,t.to)),esc(label(vehicles,t.vehicle)),id(t.lot),n(t.qty),transferStatus(t),t.status==='sent'?action('استلام','receive',t.id):'—'])));
 },
 fleet(){
  return page('المناديب وأسطول السيارات','كل سيارة مرتبطة بموقع ومندوب وخط سير، وبعهدة مخزون مستقلة.')+'<div class="tile-grid">'+vehicles.filter(v=>scope(v[2])).map(v=>'<section class="paper tile"><span class="pill">'+esc(v[5])+'</span><h2>'+esc(v[1])+'</h2><p><b>'+esc(v[3])+'</b> · '+esc(v[4])+'</p><p class="muted">'+esc(label(branches,v[2]))+'</p><p><b>'+n(vehicleStock(v[0]))+'</b> كرتونة صالحة في العهدة</p><div class="actions">'+action('تحميل','load',v[0],true)+action('رد عهدة','unload',v[0])+action('بيع','sale',v[0])+'</div></section>').join('')+'</div>'+paper('تفصيل عهدة السيارات',table(['السيارة','المنتج','التشغيلة','كرتونة','الصلاحية'],stockRows().filter(r=>r.loc.startsWith('van:')).map(r=>[esc(loc(r.loc)),esc(label(products,lot(r.lot).product)),id(r.lot),n(r.qty),dates(lot(r.lot).exp)])));
 },
 sales(){
  const os=liveSales().filter(o=>(branch||o.branch!=='factory')&&day(o.at)>=salesFrom&&day(o.at)<=salesTo);
  return page('بيع المندوبين والتحصيل','البيع حسب تاريخ الفاتورة المختار في مبيعات الفروع. البيع يخصم من عهدة السيارة.',action('＋ بيع مندوب','sale','',true))+
   '<div class="metrics">'+card(m(sum(os,o=>(o.qty-o.returned)*o.price)),'صافي الفواتير المعروضة','بعد إجمالي مرتجعات كل فاتورة','▥')+card(m(sum(os,o=>o.collected)),'المحصل','ما سُجِّل في إيصالات التحصيل','✓')+card(m(sum(os,saleDue)),'متبقي تحصيل','على العملاء','◷')+card(m(sum(os,refundDue)),'مستحق رد للعملاء','نتيجة مرتجع بعد التحصيل','↶')+'</div>'+
   paper('الفواتير التجريبية',table(['الفاتورة','العميل','السيارة','المنتج / كرتونة','الصافي','المتبقي','إجراء'],os.map(o=>[id(o.id),esc(label(customers,o.customer)),esc(label(vehicles,o.vehicle)),esc(label(products,o.product))+' / '+n(o.qty),m(saleTotal(o)-o.returned*o.price),m(saleDue(o)),'<div class="tbl-actions">'+(saleDue(o)>0?action('تحصيل','collect',o.id):'')+(o.qty>o.returned?action('مرتجع','return',o.id):'')+'</div>'])))+
   paper('إيصالات الفواتير المعروضة',table(['الإيصال','الفاتورة','المبلغ'],s.receipts.filter(r=>os.some(o=>o.id===r.sale)).map(r=>[id(r.id),id(r.sale),m(r.amount)])));
 },
 cash(){
  const b=branchChoice(), vs=vehicles.filter(v=>v[2]===b), movements=(s.cash||[]).filter(r=>r.branch===b);
  let totals;try{totals=reportPeriod(s,b,from,to);}catch{}
  const filterDates='<div class="period"><label>من <input id="from-date" type="date" value="'+esc(from)+'"></label><label>إلى <input id="to-date" type="date" value="'+esc(to)+'"></label></div>';
  return page('خزنة الموقع والإقفال','الموقع: '+label(branches,b)+' · تحصيل العميل لا يدخل الخزنة إلا بتوريد مستقل.',action('＋ توريد نقد','deposit','',true)+action('منصرف أو تحويل للمصنع','cashOut')+action('إقفال اليوم','close'))+
   '<div class="metrics">'+card(m(cashBalance(s,b)),'رصيد الخزنة الحالي','الوارد ناقص المنصرف','▥')+card(m(sum(vs,v=>repCash(s,v[0]))),'نقد مع المناديب','متحصل ولم يورّد للخزنة','◷')+'</div>'+
   paper('ملخص الفترة',filterDates+(totals?table(['صافي بيع الفترة','تحصيل العملاء','توريد المندوبين','منصرف الخزنة'],[[m(totals.net),m(totals.collections),m(totals.deposits),m(totals.outgoing)]]):empty('راجع نطاق التاريخ.')))+
   paper('حركة الخزنة',table(['الإيصال','التاريخ','البيان','السيارة','المبلغ','ملاحظة'],movements.map(r=>[id(r.id),esc(day(r.at)),r.kind==='deposit'?pill('توريد مندوب'):pill(cashCategories[r.category],'amber'),esc(r.vehicle?label(vehicles,r.vehicle):'—'),m(r.amount),esc(r.note||'—')])))+
   paper('الإقفالات المحفوظة',table(['تاريخ الإقفال','الخزنة المتوقعة','النقد المعدود','الفرق','نقد مع المناديب','مديونية العملاء','كرتونة بالمواقع','سبب الفرق'],(s.closed||[]).filter(r=>r.branch===b).map(r=>[dates(r.date),m(r.expected),m(r.counted),m(r.delta),m(r.repBalance),m(r.creditBalance),n(r.stock),esc(r.note||'—')])));
 },
 counts(){
  const b=branchChoice();
  return page('الجرد الدفتري والفعلي','الموقع: '+label(branches,b)+' · الجرد للرصيد الصالح، ولا يعدّل المخزون تلقائيًا.',action('＋ تسجيل جرد صنف','count','',true))+
   paper('الرصيد الدفتري الحالي',table(['الصنف','المخزن','عهد السيارات','إجمالي الدفتري'],branchStockSummary(s,b).map(r=>[esc(label(products,r.product)),n(r.store),n(r.vans),n(r.book)])))+
   paper('الجرد المسجل وفروق الكمية',table(['التاريخ','الصنف','الدفتري وقت الجرد','فعلي المخزن','فعلي السيارات','الإجمالي الفعلي','الفرق'],(s.counts||[]).filter(r=>r.branch===b).map(r=>[esc(day(r.at)),esc(label(products,r.product)),n(r.book),n(r.store),n(r.vans),n(r.store+r.vans),n(r.variance)])));
 },
 returns(){
  const os=liveSales();
  return page('مرتجعات وحجز','المرتجع مرتبط بتشغيلة الفاتورة ويدخل الحجز، ولا يرجع إلى الرصيد المتاح تلقائيًا.')+
    paper('المرتجعات المسجلة',table(['المرتجع','الفاتورة','التشغيلة','كرتونة','السبب'],s.returns.filter(r=>os.some(o=>o.id===r.sale)).map(r=>[id(r.id),id(r.sale),id(r.lot),n(r.qty),pill(r.reason==='expired'?'انتهاء الصلاحية':'تالف','amber')])))+
    paper('مخزون الحجز',table(['الموقع','التشغيلة','المنتج','كرتونة'],stockRows().filter(r=>r.loc.startsWith('hold:')).map(r=>[esc(loc(r.loc)),id(r.lot),esc(label(products,lot(r.lot).product)),n(r.qty)])));
 }
};
const opt=(v,t)=>'<option value="'+esc(v)+'">'+esc(t)+'</option>';
const select=(name,text,opts)=>'<label>'+esc(text)+'<select name="'+esc(name)+'" required>'+(opts.length?opts.map(([v,t])=>opt(v,t)).join(''):'<option value="">لا توجد خيارات متاحة</option>')+'</select></label>';
const input=(name,text,type='number',val='',attr='min="1" step="1"')=>'<label>'+esc(text)+'<input name="'+name+'" type="'+type+'" value="'+esc(val)+'" '+attr+' required></label>';
const lotsAt=(site,expired=false)=>s.lots.filter(l=>onHand(s,l.id,site)>0&&(expired||l.exp>=day())).map(l=>[l.id,l.id+' · '+label(products,l.product)+' · '+onHand(s,l.id,site)+' كرتونة']);
function draw(){
 if(!s)return;
 const hash=location.hash.slice(1);view=Object.hasOwn(sections,hash)?hash:'overview';
 if(hash==='main')return;
 $('nav').innerHTML=nav.map(([v,t,d])=>'<a class="nav '+(view===v?'on':'')+'" '+(view===v?'aria-current="page"':'')+' href="#'+v+'">'+icon(d)+esc(t)+'</a>').join('');
 $('crumb').textContent=nav.find(a=>a[0]===view)[1];document.title='Ledge — '+$('crumb').textContent;
 $('content').innerHTML=sections[view]();
 if(view==='overview'){const a=$('sales-from'),b=$('sales-to');a.onchange=()=>{salesFrom=a.value;draw();};b.onchange=()=>{salesTo=b.value;draw();};}
 if(view==='cash'){const a=$('from-date'),b=$('to-date');a.onchange=()=>{from=a.value;draw();};b.onchange=()=>{to=b.value;draw();};}
}
function fields(old={}){
 const qty=input('qty','الكمية بالكرتونة');
 const v=vehicles.find(v=>v[0]===ref)||vehicles.find(v=>v[0]===old.vehicle)||vehicles.find(v=>scope(v[2]))||vehicles[0];
 const row=s.sales.find(o=>o.id===ref), t=s.transfers.find(t=>t.id===ref);
 const b=branchChoice();
 const note=(text='السبب')=>input('note',text,'text','','maxlength="120"');
 if(command==='deposit')return '<p>الموقع: '+esc(label(branches,b))+'</p>'+select('vehicle','المندوب / السيارة',vehicles.filter(v=>v[2]===b&&repCash(s,v[0])>0).map(v=>[v[0],v[3]+' · '+v[1]+' · غير مورّد '+m(repCash(s,v[0]))]))+input('amount','المبلغ بالجنيه','number','','min=".01" step=".01"');
 if(command==='cashOut')return '<p>الموقع: '+esc(label(branches,b))+' · بالخزنة '+m(cashBalance(s,b))+'</p>'+select('category','التصنيف',Object.entries(cashCategories).filter(([v])=>b!=='factory'||v!=='factory'))+input('amount','المبلغ بالجنيه','number','','min=".01" step=".01"')+note();
 if(command==='count')return '<p>الموقع: '+esc(label(branches,b))+'</p>'+select('product','الصنف',products)+input('store','الفعلي في المخزن بالكرتونة','number','','min="0" step="1"')+input('vans','الفعلي في كل السيارات بالكرتونة','number','','min="0" step="1"');
 if(command==='close')return '<p>الموقع: '+esc(label(branches,b))+' · المتوقع '+m(cashBalance(s,b))+'</p>'+input('amount','النقد المعدود بالجنيه','number',(cashBalance(s,b)/100).toFixed(2),'min="0" step=".01"')+'<label>سبب الفرق (مطلوب عند وجود فرق)<input name="note" maxlength="120"></label>';
 if(command==='produce')return select('product','المنتج',products)+qty+input('mfg','تاريخ الإنتاج','date',day(),'max="'+day()+'"')+input('exp','انتهاء الصلاحية','date',offset(90),'min="'+day()+'"');
 if(command==='transfer')return select('to','فرع الاستلام',branches.filter(b=>b[0]!=='factory'))+select('vehicle','سيارة المصنع',vehicles.filter(v=>v[2]==='factory'))+select('lot','التشغيلة المتاحة بالمصنع',lotsAt('factory'))+qty;
 if(command==='receive')return '<p>استلام <b>'+n(t.qty)+'</b> كرتونة من '+id(t.lot)+' في '+esc(label(branches,t.to))+'.</p><p class="muted">التشغيلة المنتهية تذهب للحجز بدل الرصيد المتاح.</p>';
 if(command==='load'||command==='unload')return '<p>'+esc(v[1])+' · '+esc(label(branches,v[2]))+'</p>'+select('lot','التشغيلة',lotsAt(command==='load'?v[2]:vanLoc(v[0]),command==='unload'))+qty;
 if(command==='sale')return select('vehicle','سيارة المندوب',vehicles.filter(v=>scope(v[2])||v[0]===ref))+select('customer','العميل',customers.filter(c=>c[2]===v[2]))+select('product','المنتج المتاح',products.filter(p=>available(s,vanLoc(v[0]),p[0])>0).map(p=>[p[0],p[1]+' · '+m(unitPrice(p[0]))+' للكرتونة · المتاح '+n(available(s,vanLoc(v[0]),p[0]))]))+qty+select('pay','طريقة السداد',[['cash','نقدي'],['credit','آجل']]);
 if(command==='collect')return '<p>المتبقي على '+id(row.id)+' هو <b>'+m(saleDue(row))+'</b>.</p>'+input('amount','المبلغ بالجنيه','number',(saleDue(row)/100).toFixed(2),'min=".01" step=".01" max="'+saleDue(row)/100+'"');
 if(command==='return')return select('lot','التشغيلة الأصلية',row.lines.filter(l=>l.qty>(l.returned||0)).map(l=>[l.lot,l.lot+' · المتبقي '+n(l.qty-(l.returned||0))]))+qty+select('reason','سبب الحجز',[['damaged','تالف'],['expired','منتهي الصلاحية']]);
 return '';
}
function fillFields(old={}){
 $('fields').innerHTML=fields(old);
 const form=$('command-form');
 if(command==='sale'){
  if(old.vehicle&&Array.from(form.elements.vehicle.options).some(o=>o.value===old.vehicle))form.elements.vehicle.value=old.vehicle;
  form.elements.vehicle.onchange=()=>{const value=form.elements.vehicle.value;ref=value;fillFields({vehicle:value});form.elements.vehicle.focus();};
 }
}
$('content').onclick=e=>{const drill=e.target.closest('[data-sales-branch]');if(drill){branch=drill.dataset.salesBranch;$('filter-branch').value=branch;location.hash='#sales';return;}const b=e.target.closest('button[data-op]');if(!b||busy)return;command=b.dataset.op;ref=b.dataset.ref;
 $('dialog-title').textContent=names[command];$('form-error').textContent='';fillFields({vehicle:ref});$('dialog').showModal();};
async function api(path,body){
 const r=await fetch(path,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',headers:body===undefined?{}:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(12000)});
 const out=await r.json().catch(()=>({}));
 if(!r.ok)throw Object.assign(new Error(out.error||'تعذر الاتصال بخادم Ledge.'),{status:r.status});
 return out;
}
function show(res){revision=res.rev;s=res.state;$('auth').hidden=true;$('dist-frame').hidden=false;$('dist-rail').hidden=false;draw();}
function authStatus(text,showForm=true){authGen++;s=null;$('dist-frame').hidden=true;$('dist-rail').hidden=true;$('auth').hidden=false;$('dist-login').hidden=!showForm;$('auth-status').textContent=text;}
async function start(){
 try{show(await api('/api/distribution'));}
 catch(e){if(e.status===403)authStatus('الوحدة متاحة حاليًا لحساب مدير Ledge. لو دخلت بحساب تاني، سجّل دخولك بحساب المدير.');else if(e.status===401)authStatus('');else authStatus('تعذر الاتصال بـ Ledge. أعد تحميل الصفحة.');}
}
$('dist-login').onsubmit=async e=>{
 e.preventDefault();const b=e.submitter;b.disabled=true;$('auth-status').textContent='جاري تسجيل الدخول…';
 try{await api('/api/session',Object.fromEntries(new FormData(e.target)));e.target.reset();await start();}
 catch{$('auth-status').textContent='راجع اسم المستخدم وكلمة المرور وحاول تاني.';e.target.elements.password.value='';}
 finally{b.disabled=false;}
};
$('logout').onclick=async()=>{const b=$('logout');b.disabled=true;try{await api('/api/sign-out',{});pending=null;authStatus('تم تسجيل الخروج.');}catch{alert('تعذر تسجيل الخروج؛ أعد المحاولة.');}finally{b.disabled=false;}};
$('command-form').onsubmit=async e=>{
 e.preventDefault();if(busy||!s)return;
 const x=Object.fromEntries(new FormData(e.target));
 if(['load','unload'].includes(command))x.vehicle=ref;
 if(['receive','collect','return'].includes(command))x.id=ref;
 if(['count','cashOut','close'].includes(command))x.branch=branchChoice();
 for(const k of ['qty','store','vans'])if(x[k]!==undefined)x[k]=Number(x[k]);
 if(x.amount!==undefined)x.amount=Math.round(Number(x.amount)*100);
 const payload=JSON.stringify([command,x]);if(!pending||pending.payload!==payload)pending={payload,key:crypto.randomUUID()};
 busy=true;for(const k of ['confirm','close','cancel'])$(k).disabled=true;
 try{
  const result=await api('/api/distribution',{rev:revision,key:pending.key,kind:command,input:x});
  pending=null;$('dialog').close();show(result);$('toast').textContent='اتسجلت العملية في معاينة Ledge المشتركة.';clearTimeout(timer);timer=setTimeout(()=>$('toast').textContent='',3600);
 }catch(err){
  if(err.status===401){$('dialog').close();authStatus('انتهت الجلسة. سجّل دخولك من جديد.');}
  else if(err.status===409){pending=null;const latest=await api('/api/distribution').catch(()=>null);if(latest){$('dialog').close();show(latest);$('toast').textContent=err.message;}else $('form-error').textContent=err.message;}
  else if(err.status===400){pending=null;$('form-error').textContent=err.message;}
  else $('form-error').textContent='النتيجة غير مؤكدة. أعد المحاولة بنفس البيانات لتجنب التكرار.';
 }finally{busy=false;for(const k of ['confirm','close','cancel'])$(k).disabled=false;}
};
$('dialog').addEventListener('cancel',e=>{if(busy)e.preventDefault();});
for(const k of ['close','cancel'])$(k).onclick=()=>$('dialog').close();
const filter=$('filter-branch');filter.innerHTML=opt('','كل المواقع')+branches.map(b=>opt(b[0],b[1])).join('');filter.onchange=()=>{branch=filter.value;draw();};
let dark=storage('ledge-food-dark',false);function theme(){document.documentElement.dataset.theme=dark?'dark':'light';$('theme').setAttribute('aria-pressed',String(dark));}
$('theme').onclick=()=>{dark=!dark;keep('ledge-food-dark',dark);theme();};theme();
$('auth').hidden=false;void start();
window.addEventListener('hashchange',()=>{if(location.hash!=='#main'){draw();window.scrollTo(0,0);}});
setInterval(()=>{if(!s||busy||document.hidden||$('dialog').open)return;const g=authGen;void api('/api/distribution').then(r=>{if(g===authGen&&s&&!busy&&!$('dialog').open&&r.rev>revision)show(r);}).catch(e=>{if(g===authGen&&e.status===401)authStatus('انتهت الجلسة. سجّل دخولك من جديد.');});},8000);
