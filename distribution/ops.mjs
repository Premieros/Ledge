export const branches=[['factory','مصنع العاشر من رمضان','الشرقية'],['cairo','فرع القاهرة','القاهرة'],['alex','فرع الإسكندرية','الإسكندرية'],['delta','فرع طنطا','الغربية'],['upper','فرع المنيا','المنيا']];
export const products=[['tea','بسكويت الشاي','سادة',24500],['cocoa','بسكويت كاكاو','كاكاو',31800],['vanilla','ويفر فانيليا','ويفر',28000],['butter','بسكويت زبدة','زبدة',34400]];
export const vehicles=[
 ['f01','نقل المصنع 01','factory','أحمد سعيد','خط القاهرة','نقل وتوزيع'],
 ['f02','نقل المصنع 02','factory','حسن عادل','خط الدلتا','نقل وتوزيع'],
 ['c01','سيارة القاهرة 01','cairo','محمود خالد','شرق القاهرة','بيع وتوزيع'],
 ['a01','سيارة الإسكندرية 01','alex','كريم صلاح','وسط الإسكندرية','بيع وتوزيع'],
 ['d01','سيارة طنطا 01','delta','محمد عمر','طنطا والمحلة','بيع وتوزيع'],
 ['u01','سيارة المنيا 01','upper','علي حسين','المنيا وبني مزار','بيع وتوزيع']
];
export const customers=[['w01','تاجر جملة القاهرة','cairo'],['r01','متجر القاهرة','cairo'],['w02','تاجر جملة الإسكندرية','alex'],['w03','تاجر جملة الغربية','delta'],['w04','تاجر جملة المنيا','upper'],['w05','تاجر جملة الشرقية','factory']];
export const label=(list,id)=>list.find(x=>x[0]===id)?.[1]??id;
export const unitPrice=id=>products.find(p=>p[0]===id)?.[3];
const h=86400000, cairo=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'});
export const day=(t=Date.now())=>cairo.format(t);
export const offset=(n,t=Date.now())=>day(t+n*h);
const valid=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
export const sum=(xs,f)=>xs.reduce((a,b)=>a+f(b),0);
function require_(condition,msg){if(!condition)throw new Error(msg);}
const count=(value,max=100000)=>{require_(Number.isInteger(value)&&value>0&&value<=max,'اكتب كمية صحيحة أكبر من صفر.');return value;};
const matches=(list,id)=>list.some(x=>x[0]===id);
const key=(s,p)=>p+'-'+String(++s.seq).padStart(4,'0');
const focus=(s,lot)=>s.lots.find(x=>x.id===lot);
const named=(s,id)=>{const lot=focus(s,id);require_(lot,'اختر تشغيلة صحيحة.');return lot;};
export const onHand=(s,l,loc)=>s.stock.find(r=>r.lot===l&&r.loc===loc)?.qty||0;
function change(s,lot,loc,amount){
 let r=s.stock.find(x=>x.lot===lot&&x.loc===loc);
 if(!r){r={lot,loc,qty:0};s.stock.push(r);}
 require_(r.qty+amount>=0,'الرصيد المتاح في الموقع لا يكفي.');
 r.qty+=amount;
}
const sellable=(lot,d)=>lot.exp>=d;
const lane=(s,loc,prod,d)=>s.lots.filter(l=>l.product===prod&&sellable(l,d)&&onHand(s,l.id,loc)>0).sort((a,b)=>a.exp.localeCompare(b.exp)||a.id.localeCompare(b.id));
export const available=(s,loc,prod,d=day())=>sum(lane(s,loc,prod,d),l=>onHand(s,l.id,loc));
export const vanLoc=id=>'van:'+id;
export const saleTotal=o=>o.qty*o.price;
export const saleDue=o=>Math.max(0,saleTotal(o)-o.collected-o.returned*o.price);
export const refundDue=o=>Math.max(0,o.collected-(o.qty-o.returned)*o.price);
function allocate(s,src,product,qty,d){
 const ls=lane(s,src,product,d);require_(sum(ls,l=>onHand(s,l.id,src))>=qty,'الرصيد الصالح للبيع لا يكفي.');
 let left=qty;const allocations=[];
 for(const l of ls){if(!left)break;const n=Math.min(left,onHand(s,l.id,src));change(s,l.id,src,-n);allocations.push({lot:l.id,qty:n});left-=n;}
 return allocations;
}
function post(s,action,detail,now){s.activity.unshift({at:now,action,detail});}
export function branchStockSummary(s,b,d=day()){
 return products.map(([product])=>{
  const store=sum(s.lots.filter(l=>l.product===product&&sellable(l,d)),l=>onHand(s,l.id,b));
  const vans=sum(vehicles.filter(v=>v[2]===b),v=>available(s,vanLoc(v[0]),product,d));
  return {product,store,vans,book:store+vans};
 });
}
export function repCash(s,vehicle,d){
 const own=new Set(s.sales.filter(o=>o.vehicle===vehicle).map(o=>o.id));
 const income=sum(s.receipts.filter(r=>own.has(r.sale)&&(!d||day(r.at)<=d)),r=>r.amount);
 const deposited=sum((s.cash||[]).filter(r=>r.kind==='deposit'&&r.vehicle===vehicle&&(!d||day(r.at)<=d)),r=>r.amount);
 return income-deposited;
}
export function cashBalance(s,b,d){
 return sum((s.cash||[]).filter(r=>r.branch===b&&(!d||day(r.at)<=d)),r=>r.kind==='deposit'?r.amount:-r.amount);
}
export function reportPeriod(s,b,start,end){
 require_(valid(start)&&valid(end)&&start<=end,'راجع من وإلى.');
 const range=r=>{const d=day(r.at);return d>=start&&d<=end;};
 const os=s.sales.filter(o=>o.branch===b), chosen=os.filter(range), by=new Map(os.map(o=>[o.id,o]));
 const receipts=s.receipts.filter(r=>by.has(r.sale)&&range(r));
 const returned=s.returns.filter(r=>by.has(r.sale)&&range(r));
 const credits=sum(returned,r=>r.qty*by.get(r.sale).price);
 const ledger=(s.cash||[]).filter(r=>r.branch===b&&range(r));
 return {gross:sum(chosen,saleTotal),credits,net:sum(chosen,saleTotal)-credits,collections:sum(receipts,r=>r.amount),
  deposits:sum(ledger.filter(r=>r.kind==='deposit'),r=>r.amount),outgoing:sum(ledger.filter(r=>r.kind!=='deposit'),r=>r.amount)};
}
export function transact(saved,kind,x,now=Date.now()){
 const s=structuredClone(saved), today=day(now);let note='';
 s.cash??=[];s.closed??=[];s.counts??=[];
 const vehicleBranch=vehicles.find(v=>v[0]===x.vehicle)?.[2];
 const affected=['produce','transfer'].includes(kind)?'factory':kind==='receive'?s.transfers.find(t=>t.id===x.id)?.to:
   ['load','unload','sale','deposit'].includes(kind)?vehicleBranch:
   ['collect','return'].includes(kind)?s.sales.find(o=>o.id===x.id)?.branch:x.branch;
 if(affected)require_(!s.closed.some(r=>r.branch===affected&&r.date===today),'اليوم مقفل لهذا الموقع. لا يمكن إضافة حركة عليه.');

 if(kind==='produce'){
  require_(matches(products,x.product),'اختر المنتج.');
  require_(valid(x.mfg)&&valid(x.exp)&&x.mfg<=today&&x.exp>x.mfg&&x.exp>=today,'راجع الإنتاج والصلاحية، وتأكد أن التشغيلة غير منتهية.');
  const qty=count(x.qty),id=key(s,'LOT');s.lots.unshift({id,product:x.product,mfg:x.mfg,exp:x.exp,qty});
  change(s,id,'factory',qty);note=id+' · '+label(products,x.product)+' · '+qty+' كرتونة';
 }
 if(kind==='transfer'){
  require_(matches(branches,x.to)&&x.to!=='factory','اختر فرع الاستلام.');
  require_(vehicles.some(v=>v[0]===x.vehicle&&v[2]==='factory'),'اختر سيارة نقل من المصنع.');
  const lot=named(s,x.lot),qty=count(x.qty);require_(sellable(lot,today),'لا يمكن شحن تشغيلة منتهية.');
  change(s,lot.id,'factory',-qty);
  const id=key(s,'TR');s.transfers.unshift({id,to:x.to,vehicle:x.vehicle,lot:lot.id,qty,status:'sent',at:now});note=id+' إلى '+label(branches,x.to);
 }
 if(kind==='receive'){
  const t=s.transfers.find(t=>t.id===x.id);require_(t?.status==='sent','التحويل مغلق أو تم استلامه بالفعل.');
  const lot=named(s,t.lot);const ok=sellable(lot,today);change(s,t.lot,ok?t.to:'hold:'+t.to,t.qty);t.status=ok?'received':'quarantine';t.receivedAt=now;note=t.id+' · '+label(branches,t.to)+(ok?'':' · حجز لانتهاء الصلاحية');
 }
 if(kind==='load'||kind==='unload'){
  const v=vehicles.find(v=>v[0]===x.vehicle);require_(v,'اختر سيارة صحيحة.');
  const lot=named(s,x.lot),qty=count(x.qty),loc=vanLoc(v[0]);
  if(kind==='load'){require_(sellable(lot,today),'لا يمكن تحميل تشغيلة منتهية.');change(s,lot.id,v[2],-qty);change(s,lot.id,loc,qty);}
  else{change(s,lot.id,loc,-qty);change(s,lot.id,sellable(lot,today)?v[2]:'hold:'+v[2],qty);}
  note=v[1]+' · '+qty+' كرتونة · '+lot.id;
 }
 if(kind==='sale'){
  const v=vehicles.find(v=>v[0]===x.vehicle);require_(v,'اختر سيارة المندوب.');
  require_(customers.some(c=>c[0]===x.customer&&c[2]===v[2]),'العميل لازم يتبع فرع السيارة.');
  require_(matches(products,x.product),'اختر المنتج.');
  require_(['cash','credit'].includes(x.pay),'اختر طريقة السداد.');
  const qty=count(x.qty,2000),price=unitPrice(x.product);
  const lines=allocate(s,vanLoc(v[0]),x.product,qty,today),id=key(s,'SL');
  const cash=x.pay==='cash'?qty*price:0;
  s.sales.unshift({id,vehicle:v[0],branch:v[2],customer:x.customer,product:x.product,qty,price,lines,collected:cash,returned:0,at:now});
  if(cash)s.receipts.unshift({id:key(s,'RC'),sale:id,amount:cash,at:now});
  note=id+' · '+label(customers,x.customer);
 }
 if(kind==='collect'){
  const o=s.sales.find(r=>r.id===x.id);require_(o,'اختر فاتورة.');
  const amount=count(x.amount,1e9);require_(amount<=saleDue(o),'المبلغ أكبر من المتبقي على الفاتورة.');
  o.collected+=amount;s.receipts.unshift({id:key(s,'RC'),sale:o.id,amount,at:now});note=o.id;
 }
 if(kind==='return'){
  const o=s.sales.find(r=>r.id===x.id);require_(o,'اختر فاتورة.');
  const qty=count(x.qty,2000),line=o.lines.find(l=>l.lot===x.lot);
  require_(line&&qty<=line.qty-(line.returned||0),'الكمية أكبر من المتبقي من التشغيلة المبيعة.');
  line.returned=(line.returned||0)+qty;o.returned+=qty;change(s,line.lot,'hold:'+o.branch,qty);
  s.returns.unshift({id:key(s,'RT'),sale:o.id,lot:line.lot,qty,reason:x.reason==='expired'?'expired':'damaged',at:now});note=o.id+' · '+qty+' كرتونة في الحجز';
 }
 if(kind==='deposit'||kind==='cashOut'){
  const b=kind==='deposit'?vehicleBranch:x.branch,amount=count(x.amount,1e9);
  require_(matches(branches,b),'اختر الموقع.');
  if(kind==='deposit')require_(amount<=repCash(s,x.vehicle,today),'المبلغ يتجاوز النقد غير المورّد مع المندوب.');
  else {
   require_(['fuel','maintenance','road','other','factory'].includes(x.category),'اختر تصنيف المصروف.');
   require_(b!=='factory'||x.category!=='factory','التحويل للمصنع مسموح للفروع فقط.');
   require_(amount<=cashBalance(s,b,today),'رصيد الخزنة لا يكفي.');
  }
  const description=String(x.note||'').trim();
  if(kind==='cashOut')require_(description.length>=3&&description.length<=120,'اكتب سبب الحركة.');
  const id=key(s,'CS');
  s.cash.unshift({id,kind,branch:b,vehicle:kind==='deposit'?x.vehicle:'',category:x.category||'',amount,note:description,at:now});note=id+' · '+label(branches,b);
 }
 if(kind==='count'){
  require_(matches(branches,x.branch)&&matches(products,x.product),'اختر الفرع والصنف.');
  const row=branchStockSummary(s,x.branch,today).find(r=>r.product===x.product);
  require_([x.store,x.vans].every(v=>Number.isInteger(v)&&v>=0&&v<=100000),'اكتب كميات جرد صحيحة، والصفر مسموح.');
  s.counts.unshift({id:key(s,'CT'),branch:x.branch,product:x.product,book:row.book,store:x.store,vans:x.vans,variance:x.store+x.vans-row.book,at:now});
  note=label(branches,x.branch)+' · '+label(products,x.product);
 }
 if(kind==='close'){
  require_(matches(branches,x.branch),'اختر الموقع.');
  require_(Number.isInteger(x.amount)&&x.amount>=0&&x.amount<=1e9,'اكتب النقد المعدود.');
  const expected=cashBalance(s,x.branch,today), delta=x.amount-expected;
  const description=String(x.note||'').trim();
  require_(delta===0||description.length>=3&&description.length<=120,'اكتب سبب فرق الخزنة قبل الإقفال.');
  const summary=reportPeriod(s,x.branch,today,today);
  const due=sum(s.sales.filter(o=>o.branch===x.branch),saleDue);
  const vans=vehicles.filter(v=>v[2]===x.branch);
  s.closed.unshift({id:key(s,'CL'),branch:x.branch,date:today,...summary,expected,counted:x.amount,delta,note:description,
   creditBalance:due,repBalance:sum(vans,v=>repCash(s,v[0],today)),stock:sum(branchStockSummary(s,x.branch,today),r=>r.book)});
  note=label(branches,x.branch)+' · '+today;
 }
 require_(note,'إجراء غير معروف.');
 post(s,kind,note,now);return s;
}
export function seed(now=Date.now()){
 let s={version:1,seq:170,lots:[],stock:[],transfers:[],sales:[],receipts:[],returns:[],activity:[]};
 const run=(a,x)=>{s=transact(s,a,x,now);};
 for(const [p,q,d] of [['tea',850,110],['cocoa',620,95],['vanilla',480,15],['butter',390,130],['tea',250,24]])run('produce',{product:p,qty:q,mfg:offset(-4,now),exp:offset(d,now)});
 const lot=id=>s.lots.find(l=>l.product===id).id;
 for(const [to,p,q,v] of [['cairo','tea',120,'f01'],['alex','cocoa',100,'f01'],['delta','vanilla',70,'f02'],['upper','butter',65,'f02']]){
  run('transfer',{to,lot:lot(p),qty:q,vehicle:v});run('receive',{id:s.transfers[0].id});
 }
 run('transfer',{to:'alex',lot:lot('vanilla'),qty:48,vehicle:'f02'});
 for(const [vehicle,p,qty] of [['c01','tea',65],['a01','cocoa',55],['d01','vanilla',39],['u01','butter',35],['f01','butter',32]])run('load',{vehicle,lot:lot(p),qty});
 for(const [vehicle,customer,product,qty,pay] of [['a01','w02','cocoa',12,'cash'],['c01','w01','tea',18,'credit'],['d01','w03','vanilla',8,'credit']])run('sale',{vehicle,customer,product,qty,pay});
 run('collect',{id:s.sales[1].id,amount:200000});
 run('deposit',{vehicle:'a01',amount:300000});
 run('cashOut',{branch:'alex',amount:85000,category:'fuel',note:'وقود السيارة، حركة تجريبية'});
 return s;
}
