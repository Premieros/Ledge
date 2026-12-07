import {branches,products,vehicles,day,label,reportPeriod,saleDue,sum} from './distribution/ops.mjs';
const dom=(tag,value,cls)=>{const node=document.createElement(tag);if(value!=null)node.textContent=value;if(cls)node.className=cls;return node;};
const opt=(value,name)=>new Option(name,value);
const nf=new Intl.NumberFormat('ar-EG'),money=new Intl.NumberFormat('ar-EG',{style:'currency',currency:'EGP',maximumFractionDigits:2});
const f=v=>money.format(v/100),n=v=>nf.format(v);
const nodes=(tag,children,cls)=>{const out=dom(tag,null,cls);out.append(...children);return out;};
const heading=(text,children)=>nodes('section',[dom('h2',text),...children],'surface panelpad');
const empty=text=>dom('p',text,'empty');
function table(headers,rows){
 if(!rows.length)return empty('مفيش سجلات مطابقة للفلاتر.');
 const row=(cells,header)=>nodes('tr',cells.map(v=>{
  const cell=dom(header?'th':'td');if(header)cell.scope='col';if(v instanceof Node)cell.append(v);else cell.textContent=String(v);return cell;
 }));
 const wrap=nodes('div',[nodes('table',[nodes('thead',[row(headers,true)]),nodes('tbody',rows.map(v=>row(v,false)))])],'shared-report-scroll');
 wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label','جدول البيانات');return wrap;
}
const field=(name,input)=>{input.setAttribute('aria-label',name);return nodes('label',[dom('span',name),input],'form');};
const select=(options,v)=>{const input=dom('select');input.append(...options.map(([k,t])=>opt(k,t)));input.value=v;return input;};
const date=v=>{const input=dom('input');input.type='date';input.value=v;return input;};
const metric=([title,val,note])=>nodes('div',[dom('small',title),dom('strong',val),dom('small',note)],'surface panelpad shared-metric');
const codes={sent:['قيد النقل','blue'],received:['مستلم','green'],quarantine:['مستلم بالحجز','red']};

export function createManagementScreens(fetchState){
 let root=null,view='',state=null,loaded=false,pending=null,seq=0,error='',salesFrom=day(),salesTo=day(),salesBranch='',warehouseBranch='',warehouseStatus='';
 function reset(){seq++;state=null;loaded=false;pending=null;root=null;view='';error='';salesFrom=salesTo=day();salesBranch=warehouseBranch=warehouseStatus='';}
 function open(target,screen){root=target;view=screen;if(!loaded){if(!pending)void load();else draw();}else draw();}
 function load(){
  if(pending)return pending;
  const stamp=seq;error='';draw();
  const work=fetchState().then(next=>{
   if(stamp!==seq)return;
   if(!next||!Array.isArray(next.sales)||!Array.isArray(next.transfers))throw Error('شكل البيانات غير متاح.');
   state=next;loaded=true;
  }).catch(()=>{
   if(stamp!==seq)return;
   error='تعذر جلب بيانات المعاينة. جرّب تحديث الشاشة.';
  }).finally(()=>{if(stamp===seq){pending=null;draw();}});
  pending=work;draw();return work;
 }
 function controls(fields){
  const b=dom('button',pending?'جاري التحديث…':'تحديث البيانات','btn');b.type='button';b.disabled=Boolean(pending);b.onclick=()=>void load();
  return nodes('div',[...fields,b],'surface tools shared-report-controls');
 }
 function sales(){
  const branch=select([['','كل الفروع البيعية'],...branches.filter(b=>b[0]!=='factory')],salesBranch),start=date(salesFrom),end=date(salesTo);
  branch.onchange=()=>{salesBranch=branch.value;draw();};
  start.onchange=()=>{salesFrom=start.value;draw();};end.onchange=()=>{salesTo=end.value;draw();};
  const toolbar=controls([field('الفرع',branch),field('من',start),field('إلى',end)]);
  if(!state)return [toolbar,empty(error||'جاري تحميل بيانات المبيعات…')];
  let list;
  try{
   list=branches.filter(([key])=>key!=='factory'&&(!salesBranch||key===salesBranch)).map(([key,title])=>{
    const period=reportPeriod(state,key,salesFrom,salesTo);
    const balance=sum(state.sales.filter(s=>s.branch===key),saleDue);
    return {title,...period,balance};
   });
  }catch{return [toolbar,empty('اختار تاريخ بداية ونهاية صالحين.')];}
  const total=key=>f(sum(list,r=>r[key]));
  const metrics=nodes('div',[[ 'صافي المبيعات',total('net'),'بعد المرتجعات في الفترة'],['تحصيل العملاء',total('collections'),'حسب تاريخ الإيصال'],['المديونية الحالية',total('balance'),'خارج فلتر التاريخ']].map(metric),'shared-metrics');
  const content=table(['الفرع','إجمالي المبيعات','المرتجعات','صافي المبيعات','التحصيل','المديونية الحالية'],
   list.map(r=>[r.title,f(r.gross),f(r.credits),f(r.net),f(r.collections),f(r.balance)]));
  return [toolbar,...(error?[empty(error)]:[]),metrics,heading('مقارنة الفروع', [content])];
 }
 function warehouse(){
  const branch=select([['','كل الفروع المستلمة'],...branches.filter(b=>b[0]!=='factory')],warehouseBranch);
  const status=select([['','كل الحالات'],['sent','قيد النقل'],['received','مستلم'],['quarantine','مستلم بالحجز']],warehouseStatus);
  branch.onchange=()=>{warehouseBranch=branch.value;draw();};status.onchange=()=>{warehouseStatus=status.value;draw();};
  const toolbar=controls([field('الفرع المستلم',branch),field('الحالة',status)]);
  if(!state)return [toolbar,empty(error||'جاري تحميل التحويلات…')];
  const rows=state.transfers.filter(t=>(!warehouseBranch||t.to===warehouseBranch)&&(!warehouseStatus||t.status===warehouseStatus));
  const metrics=nodes('div',[[ 'التحويلات',n(rows.length),'إجمالي الحركات المعروضة'],['الكمية قيد النقل',n(sum(rows.filter(t=>t.status==='sent'),x=>x.qty)),'كرتونة'],['الكمية المستلمة',n(sum(rows.filter(t=>t.status==='received'),x=>x.qty)),'كرتونة دون الحجز']].map(metric),'shared-metrics');
  const content=table(['رقم التحويل','التاريخ','من','إلى','السيارة','الصنف','الكمية','الحالة'],rows.map(t=>{
   const l=state.lots.find(x=>x.id===t.lot),[text,color]=Object.hasOwn(codes,t.status)?codes[t.status]:['غير محددة',''];
   return [t.id,day(t.at),label(branches,'factory'),label(branches,t.to),label(vehicles,t.vehicle),l?label(products,l.product):'—',n(t.qty),dom('span',text,'pill '+color)];
  }));
  return [toolbar,...(error?[empty(error)]:[]),metrics,heading('سجل تحويلات المخازن', [content])];
 }
 function draw(){if(root)root.replaceChildren(...(view==='warehouse'?warehouse():sales()));}
 return {open,reset};
}
