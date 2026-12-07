// UI fixtures only. These deliberately never enter the order, inventory or cash stores.
const L=(en,ar)=>[en,ar];
const label={
 context:L('Factory & distribution','المصنع والتوزيع'),
 sample:L('Design preview · sample records only','معاينة تصميم · أمثلة افتراضية فقط'),
 noWrite:L('Samples are not sales, stock or customer records.','الأمثلة لا تدخل في المبيعات أو المخزون أو حسابات العملاء.'),
 factory:L('Biscuit factory','مصنع البسكويت'),
 branches:L('Branch network','شبكة الفروع'),
 representatives:L('Sales representatives','مناديب البيع'),
 fleet:L('Vehicles','السيارات'),
 sites:L('All sites','كل المواقع'),
 location:L('Location','الموقع'),route:L('Route','خط السير'),
 vehicle:L('Vehicle','السيارة'),rep:L('Representative','المندوب'),kind:L('Type','النوع'),status:L('Status','الحالة'),
 runs:L('Production batches','تشغيلات الإنتاج'),product:L('Product','الصنف'),batch:L('Batch','التشغيلة'),packed:L('Packaging','التعبئة'),
 mfg:L('Manufactured','تاريخ الإنتاج'),expiry:L('Best before','الصلاحية'),
 qty:L('Cartons','كرتونة'), province:L('Governorate','المحافظة'),
 parties:L('Sales channels','قنوات البيع'), wholesale:L('Wholesale','جملة'), retail:L('Retail','تجزئة'),
 cash:L('Customer collections','تحصيل العملاء'),deposit:L('Cash remitted to branch','المورد لخزنة الفرع'),
 staged:L('Awaiting dispatch','جاهزة للشحن'),review:L('Under review','تحت المراجعة'),
 onRoute:L('On route','على خط السير'), ready:L('Ready','متاحة'), maintenance:L('In maintenance','صيانة'),
 active:L('Assigned','مُسند'), transport:L('Factory transport','نقل المصنع'), delivery:L('Branch distribution','توزيع الفرع'),
 repCard:L('Assignment card','بطاقة التوزيع'),
}
const sites=[
 ['factory',L('Main factory','المصنع الرئيسي'),L('Sharqia','الشرقية'),L('Production and dispatch','إنتاج وشحن')],
 ['cairo',L('Cairo outlet','فرع القاهرة'),L('Cairo','القاهرة'),L('Wholesale and retail','جملة وتجزئة')],
 ['alex',L('Alexandria outlet','فرع الإسكندرية'),L('Alexandria','الإسكندرية'),L('Wholesale and retail','جملة وتجزئة')],
 ['delta',L('Tanta outlet','فرع طنطا'),L('Gharbia','الغربية'),L('Wholesale and retail','جملة وتجزئة')]
];
const vehicles=[
 ['F-01','factory',L('Factory → Cairo','المصنع ← القاهرة'),label.transport,label.onRoute],
 ['F-02','factory',L('Factory → Delta','المصنع ← الدلتا'),label.transport,label.maintenance],
 ['C-01','cairo',L('Cairo East','شرق القاهرة'),label.delivery,label.onRoute],
 ['A-01','alex',L('Alexandria Central','وسط الإسكندرية'),label.delivery,label.ready],
 ['T-01','delta',L('Tanta and Mahalla','طنطا والمحلة'),label.delivery,label.ready]
];
const reps=[
 ['R-01','cairo','C-01',label.wholesale],
 ['R-02','alex','A-01',label.retail],
 ['R-03','delta','T-01',label.wholesale]
];
const lots=[
 ['LOT-101',L('Tea biscuits','بسكويت الشاي'),L('24 boxes per carton','٢٤ علبة في الكرتونة'),140,'2026-12-02','2027-06-02',label.staged],
 ['LOT-102',L('Cocoa wafer','ويفر كاكاو'),L('18 boxes per carton','١٨ علبة في الكرتونة'),96,'2026-12-03','2027-06-03',label.staged],
 ['LOT-103',L('Vanilla biscuits','بسكويت فانيليا'),L('24 boxes per carton','٢٤ علبة في الكرتونة'),52,'2026-12-04','2027-06-04',label.review]
];
export const industryPages=['factory','branches','representatives','fleet'];
export function industryLinks(ar){
 const tx=x=>x[ar?1:0];
 return [['factory',label.factory,'cube'],['branches',label.branches,'grid'],['representatives',label.representatives,'receipt'],['fleet',label.fleet,'truck']].map(([route,name,icon])=>[route,tx(name),icon]);
}
export function industryScreen(page,query,ar,h){
 const {intro,link,table,cards,e,empty}=h,t=x=>Array.isArray(x)?x[ar?1:0]:x;
 const getSite=x=>sites.find(y=>y[0]===x), getVehicle=x=>vehicles.find(y=>y[0]===x);
 const siteParam=query.get('site'), site=getSite(siteParam)?.[0]||'';
 const filters=(trim=false)=>'<div class="surface tools industry-tools" aria-label="'+e(t(label.location))+'">'+[['',label.sites],...sites.filter(x=>!trim||x[0]!=='factory').map(([k,v])=>[k,v])].map(([key,name])=>
  '<a class="btn '+(key===site?'lime':'')+'" '+(key===site?'aria-current="true" ':'')+'href="#'+page+(key?'?site='+encodeURIComponent(key):'')+'">'+e(t(name))+'</a>').join('')+'</div>';
 const note='<div class="surface tools industry-note"><strong>'+e(t(label.sample))+'</strong><small>'+e(t(label.noWrite))+'</small></div>';
 const pill=(x,style='green')=>'<span class="pill '+style+'">'+e(t(x))+'</span>';
 const code=x=>'<bdi class="industry-code">'+e(x)+'</bdi>';
 const row=cols=>'<tr>'+cols.map(x=>'<td>'+x+'</td>').join('')+'</tr>';
 const box=(name,heads,rows,none)=>'<section class="surface panelpad industry-panel"><h2>'+e(t(name))+'</h2>'+table(heads.map(x=>e(t(x))),rows.join('')||empty(e(t(none)),heads.length),e(t(name)))+'</section>';
 const title=(name,description,actions)=>intro(e(t(label.context)),e(t(name)),e(t(description)),actions)+note;
 if(page==='factory'){
  return title(label.factory,L('Review the batch, packaging and availability before dispatch.','راجع التشغيلة والتعبئة والصلاحية قبل الشحن.'),link(t(L('Stock transfers','تحويلات المخازن')),'stock-transfers','','truck')+link(t(L('Existing recipes','الوصفات الحالية')),'recipes','','receipt'))+
   cards([[t(label.runs),lots.length,t(L('Illustrative batches','تشغيلات للتوضيح'))],[t(label.staged),lots.filter(l=>l[6]===label.staged).length,t(L('Approved sample rows','صفوف نموذجية'))],[t(label.review),lots.filter(l=>l[6]===label.review).length,t(L('Kept apart from dispatch','خارج الشحن'))]],3)+
   box(label.runs,[label.batch,label.product,label.packed,label.qty,label.mfg,label.expiry,label.status],lots.map(([id,p,pack,q,due,exp,state])=>row([code(id),e(t(p)),e(t(pack)),q,code(due),code(exp),pill(state,state===label.review?'blue':'green')])),L('No sample batches','لا توجد تشغيلات في المثال'));
 }
 if(page==='branches'){
  const active=sites.filter(x=>x[0]!=='factory'&&(!site||x[0]===site));
  return title(label.branches,L('Branch sales stay separate from warehouse movements.','مبيعات الفروع منفصلة عن حركة المخازن.'),link(t(L('Branch sales','مبيعات الفروع')),'branch-sales','','chart')+link(t(L('Stock transfers','تحويلات المخازن')),'stock-transfers','','truck'))+
   filters(true)+'<div class="industry-sites">'+active.map(([key,name,province,channel])=>
   '<article class="surface panelpad"><small>'+e(t(province))+'</small><h2>'+e(t(name))+'</h2>'+pill(channel)+'<div class="row">'+link(t(label.representatives),'representatives?site='+key)+link(t(label.fleet),'fleet?site='+key)+'</div></article>').join('')+'</div>'+
   (active.length?'':'<p class="empty">'+e(t(L('No branch for this selection','لا فرع مطابق للاختيار')))+'</p>');
 }
 if(page==='representatives'){
  const active=reps.filter(x=>!site||x[1]===site);
  return title(label.representatives,L('See each representative’s branch, vehicle and route.','راجع فرع كل مندوب والسيارة وخط السير المسند له.'),link(t(L('Recorded sales','المبيعات المسجلة')),'branch-sales','','chart'))+
   filters(true)+box(label.repCard,[label.rep,label.location,label.vehicle,label.route,label.parties,label.status],active.map(([id,site,van,channel])=>row([code(id),e(t(getSite(site)[1])),link(van,'fleet?site='+site),e(t(getVehicle(van)[2])),pill(channel),pill(label.active)])),L('No representative assigned for this selection','مفيش مندوب في المثال للموقع ده'))+
   '<section class="surface panelpad"><h2>'+e(t(L('Cash handling','حركة النقدية')))+'</h2><div class="industry-split"><div><strong>'+e(t(label.cash))+'</strong><small>'+e(t(L('Recorded when the customer pays.','تتحسب عند دفع العميل.')))+'</small></div><div><strong>'+e(t(label.deposit))+'</strong><small>'+e(t(L('Separate from the customer receipt.','حركة منفصلة عن إيصال العميل.')))+'</small></div></div></section>';
 }
 const active=vehicles.filter(x=>!site||x[1]===site);
 return title(label.fleet,L('Separate factory transport from branch distribution vehicles.','ميّز بين عربيات نقل المصنع وعربيات توزيع الفروع.'),link(t(L('Stock transfers','تحويلات المخازن')),'stock-transfers','','truck'))+
  filters()+cards([[t(label.fleet),active.length,t(L('Selected site','الموقع المحدد'))],[t(label.onRoute),active.filter(x=>x[4]===label.onRoute).length,t(L('Sample status','حالة افتراضية'))],[t(label.maintenance),active.filter(x=>x[4]===label.maintenance).length,t(L('Sample status','حالة افتراضية'))]],3)+
  box(L('Fleet directory','سجل السيارات'),[label.vehicle,label.location,label.kind,label.route,label.rep,label.status],active.map(([id,b,route,kind,state])=>row([code(id),e(t(getSite(b)[1])),e(t(kind)),e(t(route)),code(reps.find(r=>r[2]===id)?.[0]||'—'),pill(state,state===label.maintenance?'red':state===label.onRoute?'blue':'green')])),L('No vehicles for this selection','مفيش سيارات في المثال للموقع ده'));
}
