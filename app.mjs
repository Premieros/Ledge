import {activeTables,floorImage,setFloorImage,imageIsSafe,tablePosition,moveTableMarker,archiveTable,addFloorTable,readFloorImage} from './floor-layout.mjs';
import {addParty,partyList,findParty,partyTitle,addSupplierBill,paySupplierBill} from './parties.mjs';
import {partyPage} from './party-views.mjs';
import {customerNames,customerHistory} from './customer-history.mjs';
import {bookTable,queueGuest,availableForQueue,arrivals,seatGuest,cancelArrival,releaseEmptyTable} from './bookings.mjs';
import {translateText,localizeTree} from './locale.mjs';
import {initializeMaterials,addMaterial,receiveMaterial,saveRecipe,withMaterialSale,consumptionReport} from './materials.mjs';
import {businessZone,businessDay,dailyDates,dailyReport,closeBusinessDay} from './daily.mjs';
import {activeShift,openShift,addCashMovement,settleInShift,refundInShift,shiftReport,closeShift} from './shifts.mjs';
import {areas,menuCategories,stations,serviceNames,restaurantSeed,tableState,holdTicket,advanceDish,settleTicket,equalShares,ticketTotal,moveTableTicket,mergeTableTickets} from './restaurant.mjs';
import {day,categories,suppliers,seed,totals,units,sell,refund,receivePO,metrics,filterOrders,discountLimit,validateDiscount} from './model.mjs';
let ticketObserver;
const $=(s,e=document)=>e.querySelector(s), app=$('#app'),panel=$('#panel'), notice=$('#notice'), key='ledge-restaurant-v1';
let db;try{db=JSON.parse(localStorage.getItem(key))||restaurantSeed()}catch{db=restaurantSeed()}
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
let editingFloor='',dragMarker=null,skipMarker='',floorUpload=null;
let currentTicket=null, activeArea='', kitchenStation='', showHeld=false, showPastArrivals=false;
let registerDensity='visual',paymentDraft=null,daySelected=businessDay(),rawFrom=businessDay(Date.now()-6*86400000),rawTo=businessDay();
const emptyTicket=()=>({category:'',search:'',cart:{},customer:'',customerId:'',discount:0,payment:'Card',service:'takeaway',notes:{}});
const isArabic=()=>db.settings.language==='ar';
const favoriteIds=()=>Array.isArray(db.settings.posFavorites)?db.settings.posFavorites:[4,5,7,10];
const ui=x=>isArabic()?translateText(x):x;
function applyLocale(){document.documentElement.lang=isArabic()?'ar':'en';document.documentElement.dir=isArabic()?'rtl':'ltr'}
const localize=root=>{if(isArabic())localizeTree(root)};
const media=matchMedia('(prefers-color-scheme: dark)');let route,previous,paint='',motionHint='',closing,ticketFx,liveCount=0,filters={status:'',channel:'',search:'',sort:'date',asc:false},limit=25,stock={status:'',category:'',search:''},reg=emptyTicket(),reportWeeks=12,overviewDays=30,purchaseFilter='Open',undo=null,noticeTimer,dialogState,navKey=0;
let customerFilter={customer:'',from:businessDay(Date.now()-30*86400000),through:businessDay()};
const nav=[['overview','Overview','grid'],['register','Register','bag'],['shifts','Shifts','receipt'],['daily','Day close','chart'],['floor','Floor','grid'],['bookings','Bookings','grid'],['kitchen','Kitchen','receipt'],['orders','Orders','receipt'],['customer-history','Customer history','receipt'],['accounts','Customer and supplier accounts','receipt'],['products','Stock','cube'],['stock-transfers','Stock transfers','truck'],['materials','Materials','cube'],['recipes','Recipes','bag'],['consumption','Consumption','chart'],['purchasing','Purchasing','truck'],['reports','Reports','chart'],['branch-sales','Branch sales','chart'],['settings','Settings','settings']];
const paths={grid:'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z',bag:'M3 8h18l-2 13H5L3 8zm5 0V6a4 4 0 0 1 8 0v2m-7 5h6',receipt:'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6m-6 4h6m-6 4h4',cube:'M3 7l9-4 9 4v10l-9 4-9-4zm0 0 9 4 9-4m-9 4v10',truck:'M2 5h13v12H2zm13 4h4l3 4v4h-7M7 17a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm11 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',chart:'M3 21h18M6 17v-6m6 6V5m6 12V9',settings:'M12 3l3 2 3 .3.7 3L21 12l-2.3 3.7-.7 3-3 .3-3 2-3-2-3-.3-.7-3L3 12l2.3-3.7.7-3 3-.3zM15 12a3 3 0 1 0-6 0 3 3 0 0 0 6 0Z',search:'M10.5 3a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15zM16 16l5 5',bell:'M10 21h4m-9-5h14l-2-3V9a5 5 0 0 0-10 0v4z',moon:'M20 15A8 8 0 0 1 9 4a9 9 0 1 0 11 11z',sun:'M12 2v3m0 14v3M2 12h3m14 0h3M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z',plus:'M12 5v14M5 12h14',download:'M12 3v12m-5-5 5 5 5-5M4 19h16',world:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18m-9-9c-5 4-5 14 0 18 5-4 5-14 0-18z',close:'M6 6l12 12M18 6 6 18',logo:'M3 19h18m-16-2V9a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v8m0-4h4a2 2 0 0 1 2 2v2'};
const I=n=>'<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[n]+'"/></svg>';
const e=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])), number=x=>x.toLocaleString('en-US'), money=(x,whole=false,currency=db.settings.currency)=>new Intl.NumberFormat('en-US',{style:'currency',currency,...(whole?{maximumFractionDigits:0}:{})}).format(x/100), sum=(arr,fn)=>arr.reduce((a,o)=>a+fn(o),0), initials=x=>x.split(' ').slice(0,2).map(y=>y[0]).join('').toUpperCase(), today=(time,now=Date.now())=>new Date(time).toDateString()===new Date(now).toDateString(), when=t=>{let d=new Date(t);return (today(t)?'Today':today(t,Date.now()-day)?'Yesterday':d.toLocaleDateString('en-US',{month:'short',day:'numeric'}))+', '+d.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'})};
const btn=(label,action,style='',icon='',value='')=>'<button type="button" class="btn '+style+'" data-act="'+action+'" data-value="'+e(value)+'">'+(icon?I(icon):'')+label+'</button>';
const link=(label,dest,style='',icon='')=>'<a class="btn '+style+'" href="#'+dest+'">'+(icon?I(icon):'')+label+'</a>';
const opts=(list,selected)=>list.map(x=>{const [v,l]=Array.isArray(x)?x:[x,x];return '<option value="'+e(v)+'" '+(v===selected?'selected':'')+'>'+e(l)+'</option>'}).join('');
const seg=(list,sel,action,label)=>'<div class="seg" role="group" aria-label="'+label+'">'+list.map(x=>{const [v,l]=Array.isArray(x)?x:[x,x];return '<button type="button" aria-pressed="'+(String(v)===String(sel))+'" data-act="'+action+'" data-value="'+e(v)+'">'+e(l)+'</button>'}).join('')+'</div>';
const avatar=n=>'<span class="avatar" aria-hidden="true" style="background:color-mix(in srgb, hsl('+((n.charCodeAt(0)||70)*29%360)+' 63% 82%) 60%, var(--surface))">'+e(initials(n))+'</span>';
const thumb=p=>p.photo?'<img class="thumb" alt="" src="'+e(p.photo)+'">':'<span class="thumb" aria-hidden="true">'+e(p.icon||'◈')+'</span>';
const status=s=>'<span class="pill status '+(['Completed','Received'].includes(s)?'green':['To ship','Sent'].includes(s)?'blue':['Refunded','Out'].includes(s)?'red':'')+'">● '+e(s)+'</span>';
const channel=s=>'<span class="pill '+(s==='Online'?'blue':'')+'">'+I(s==='Online'?'world':'bag')+e(s)+'</span>';
const table=(heads,body,title)=>'<div class="tablewrap"><table aria-label="'+title+'" class="responsive-table"><thead><tr>'+heads.map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table></div>';
function prepareResponsive(root){
 root.querySelectorAll('.responsive-table').forEach(t=>{
  const columns=[...t.querySelectorAll('th')].map(x=>x.textContent.trim().replace(/[⇅↑↓]/g,'').trim());
  t.querySelectorAll('tbody tr').forEach(row=>[...row.cells].forEach((cell,i)=>{if(i&&cell.colSpan===1)cell.dataset.column=columns[i]}))
 });
 ticketObserver?.disconnect();
 const jump=$('.ticket-jump',root), ticket=$('#register-ticket',root);
 if(jump&&ticket){
  ticketObserver=new IntersectionObserver(([entry])=>{jump.hidden=entry.isIntersecting},{rootMargin:'0px 0px -136px 0px'});
  ticketObserver.observe(ticket);
 }
}

const empty=(s,cols=1)=>'<tr><td class="empty" colspan="'+cols+'">'+s+'</td></tr>';
const intro=(tag,title,sub,actions='')=>'<div class="intro"><div><div class="eyebrow">'+tag+'</div><h1>'+title+'</h1>'+(sub?'<p class="muted">'+sub+'</p>':'')+'</div><div class="row">'+actions+'</div></div>';
const card=([label,val,note,url],i)=>'<article class="card" style="--i:'+i+'">'+(url?'<a href="'+url+'">':'')+'<label>'+label+'</label><strong>'+val+'</strong><small>'+note+'</small>'+(url?'</a>':'')+'</article>';
const cards=(rows,cols=4)=>'<section class="cards" style="--cols:'+cols+'">'+rows.map(card).join('')+'</section>';
const low=()=>db.products.filter(p=>p.stock<=p.reorder);
const pending=()=>db.orders.filter(o=>o.status==='To ship');
function theme(){document.documentElement.dataset.theme=db.settings.theme==='system'?(media.matches?'dark':'light'):db.settings.theme;document.documentElement.style.setProperty('--accent',db.settings.accent)}
media.addEventListener('change',()=>{theme();setThemeButton()});
function save(){localStorage.setItem(key,JSON.stringify(db))}
function notify(msg,canUndo=false){clearTimeout(noticeTimer);notice.innerHTML=e(ui(msg))+(canUndo?btn('Undo','undo'):'');localize(notice);notice.classList.add('show');noticeTimer=setTimeout(()=>notice.classList.remove('show'),4500)}
function change(fn,msg,undoable=false){const before=structuredClone(db);try{const result=fn();save();if(undoable)undo=before;else undo=null;refresh();if(msg)notify(msg,undoable);return result}catch(err){db=before;notify(err.message||'Unable to save changes.');return null}}
function shell(){applyLocale();$('#panel').dir=document.documentElement.dir;$('.skip').textContent=ui('Skip to content');app.innerHTML='<nav class="rail" aria-label="Main"><a class="mark" href="#overview" aria-label="Ledge overview">'+I('logo')+'</a>'+nav.map(([r,label,icon])=>'<a class="navlink '+r+'" href="#'+r+'" data-route="'+r+'">'+I(icon)+'<span>'+label+'</span>'+(['orders','products'].includes(r)?'<span id="badge-'+r+'" class="bubble '+(r==='products'?'low':'')+'"></span>':'')+'</a>').join('')+'</nav><header><a class="wordmark" href="#overview">Ledge</a><span class="shop"><i class="dot"></i><b id="shop-name"></b><span class="location" id="shop-location"></span></span><div class="searchwrap">'+I('search')+'<input id="global" type="search" aria-label="Search products, orders and suppliers" placeholder="Search products, orders, suppliers" autocomplete="off"><kbd>/</kbd><div class="results" hidden id="results"></div></div><div class="head-actions"><button type="button" class="chip live" data-act="live"><i class="dot"></i>Live <small id="live-count" hidden></small></button><button type="button" class="round" aria-label="Stock alerts" aria-expanded="false" data-act="alerts">'+I('bell')+'</button><div class="alerts" id="alerts" hidden></div><button type="button" class="round" data-act="theme" aria-label="Switch theme"></button><a class="btn lime" href="#register" aria-label="New sale">'+I('plus')+' New sale <kbd>N</kbd></a><span class="avatar" title="Noor Haddad">NH</span></div></header><main id="main" tabindex="-1"></main>';localize(app)}
function setThemeButton(){const b=$('[data-act=theme]');if(!b)return;const dark=document.documentElement.dataset.theme==='dark';b.innerHTML=I(dark?'sun':'moon');b.setAttribute('aria-label',ui('Switch to '+(dark?'light':'dark')+' theme'))}
function refresh(){theme();setThemeButton();$('#shop-name').textContent=db.settings.name;$('#shop-location').textContent=' · '+db.settings.location;$('#badge-orders').textContent=pending().length;$('#badge-products').textContent=low().length;const lc=$('#live-count');lc.textContent='+'+liveCount;lc.hidden=!liveCount;$('[data-act=live]').setAttribute('aria-pressed',db.settings.live);$('#alerts').innerHTML='<div class="row" style="justify-content:space-between;padding:6px"><b>Running low</b><a href="#products?status=Low">See all</a></div>'+low().slice(0,5).map(p=>'<a href="#products?p='+p.id+'">'+e(p.name)+' <small>· '+p.stock+' left</small></a>').join('');renderPage()}
function animateRoute(root){
 const title=$('h1',root);
 if(title&&!isArabic()){const chars=Array.from(title.textContent);title.setAttribute('aria-label',title.textContent);title.replaceChildren(...chars.map((c,i)=>{const span=document.createElement('span');span.textContent=c===' '?'\u00a0':c;span.className='motion-glyph';span.setAttribute('aria-hidden','true');span.style.setProperty('--step',i);return span}))}
 root.classList.add('route-motion');
 if(title&&isArabic())title.classList.add('motion-ar-title');
}
function transitionMetrics(root,prior,onEntry){
 root.querySelectorAll('.card strong').forEach((el,i)=>{
  const next=el.textContent, match=next.match(/^([^\d−-]*)([−-]?[\d,.]+)(.*)$/);if(!match)return;
  const parse=v=>Number(v.replace(/[,\u00a0]/g,'').replace('−','-'));
  const target=parse(match[2]), old=prior[i]?.match(/^([^\d−-]*)([−-]?[\d,.]+)(.*)$/);
  const start=onEntry?0:old&&old[1]===match[1]&&old[3]===match[3]?parse(old[2]):target;
  if(!Number.isFinite(start)||!Number.isFinite(target)||start===target)return;
  const screen=document.createElement('span'),visual=document.createElement('span');
  screen.className='sr-only';screen.textContent=next;visual.setAttribute('aria-hidden','true');visual.textContent=next;el.replaceChildren(screen,visual);
  function frame(now){if(!el.isConnected)return;if(reduce.matches){visual.textContent=next;return}
   if(!frame.start)frame.start=now+(onEntry?75+i*36:0);
   const progress=Math.min(1,Math.max(0,(now-frame.start)/520));
   const value=Math.round(start+(target-start)*(1-(1-progress)**3));
   visual.textContent=progress===1?next:match[1]+number(value)+match[3];if(progress<1)requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
 })
}
const ease='cubic-bezier(.22,1,.36,1)';
function anim(el,frames,options){if(!el||reduce.matches)return;return el.animate(frames,{easing:ease,...options})}
function renderPage(){
 const current=document.activeElement,id=current?.id,root=$('#main');
 const keep=current?.matches('input,select,button')&&root.contains(current), selection=keep&&typeof current.selectionStart==='number'?[current.selectionStart,current.selectionEnd]:null;
 const fallback=keep&&current.dataset.act?[current.dataset.act,current.dataset.value]:null;
 const sig=JSON.stringify({route,filters,stock,overviewDays,reportWeeks,purchaseFilter,reg:reg.category+'|'+reg.search+'|'+registerDensity});
 const onEntry=route!==previous, changed=paint!==sig, hint=motionHint;motionHint='';
 const before=new Map([...root.querySelectorAll('[data-motion-row]')].map(el=>[el.dataset.motionRow,el.getBoundingClientRect().top]));
 const oldMetrics=[...root.querySelectorAll('.card strong')].map(el=>$('.sr-only',el)?.textContent??el.textContent);
 const oldMini=[...root.querySelectorAll('.pos-mini strong')].map(el=>el.textContent);
 const oldBars=[...root.querySelectorAll('.bar')].map(el=>el.style.height);
 root.classList.remove('route-motion');
 root.innerHTML=({overview,register,shifts,daily,floor,bookings,kitchen,orders,products,materials,recipes,consumption,purchasing,reports,'customer-history':customerPage,accounts:()=>partyPage(db,{e,money,title:intro,table,empty,field,select,btn,link,when}),settings,'branch-sales':branchSales,'stock-transfers':stockTransfers}[route]||orders)();
 localize(root);prepareResponsive(root);
 if(!reduce.matches){
  if(onEntry)animateRoute(root);
  transitionMetrics(root,oldMetrics,onEntry);
  if(!onEntry)root.querySelectorAll('.pos-mini strong').forEach((el,i)=>{if(oldMini[i]!=null&&oldMini[i]!==el.textContent)anim(el,[{transform:'scale(.84)',opacity:.58},{transform:'scale(1.08)',opacity:1},{transform:'none',opacity:1}],{duration:280});});
  if(changed||hint==='live'||hint==='more'){
   const rows=[...root.querySelectorAll('[data-motion-row]')];
   const positions=rows.map(el=>el.getBoundingClientRect().top);
   rows.forEach((el,i)=>{
    const from=before.get(el.dataset.motionRow),delta=from===undefined?0:from-positions[i];
    if(onEntry||from===undefined)anim(el,[{opacity:0,transform:'translateY(7px)'},{opacity:1,transform:'translateY(0)'}],{duration:260,delay:onEntry?130+Math.min(i,7)*24:Math.min(i,5)*22,fill:'backwards'});
    else if(Math.abs(delta)>1&&Math.abs(delta)<420)anim(el,[{transform:'translateY('+delta+'px)'},{transform:'translateY(0)'}],{duration:280});
    if(hint==='live'&&from===undefined)anim(el,[{backgroundColor:'color-mix(in srgb,var(--accent) 40%,var(--surface))'},{backgroundColor:'transparent'}],{duration:1150});
   });
  }
  if(onEntry||changed||hint==='live'){
   root.querySelectorAll('.bar').forEach((el,i)=>{
    const final=el.style.height,initial=!onEntry&&oldBars[i]?oldBars[i]:'0%';
    anim(el,[{height:initial,opacity:onEntry?.35:1},{height:final,opacity:1}],{duration:520,delay:Math.min(i,14)*19,fill:'backwards'})
   });
   if(changed&&!onEntry&&route==='register')root.querySelectorAll('.pos-product-frame').forEach((el,i)=>anim(el,[{opacity:.45,transform:'translateY(6px)'},{opacity:1,transform:'none'}],{duration:255,delay:Math.min(i,8)*19,fill:'backwards'}));
  }
  if(ticketFx){const fx=ticketFx;ticketFx=null;const line=root.querySelector('[data-ticket-line="'+fx.id+'"]');anim(line??$('.ticket .total',root),[{transform:fx.first?'translateX(10px) scale(.98)':'scale(.98)',opacity:.55},{transform:'none',opacity:1}],{duration:320});}
 }
 if(ticketFx)ticketFx=null;
 if(keep&&!onEntry){const el=(id&&document.getElementById(id))||(fallback&&[...root.querySelectorAll('[data-act]')].find(el=>el.dataset.act===fallback[0]&&el.dataset.value===fallback[1]));if(el){el.focus({preventScroll:true});if(selection)el.setSelectionRange(...selection)}}
 previous=route;paint=sig;
}
function getRoute(){const [page,q]=location.hash.slice(1).split('?');const r=nav.some(x=>x[0]===page)?page:'floor';const params=new URLSearchParams(q);if(r!==route){window.scrollTo(0,0);limit=25;}route=r;if(r==='customer-history'&&params.has('account')&&findParty(db,'customer',params.get('account')))customerFilter.customer='account:'+params.get('account');if(r==='orders')filters.status=params.get('status')||'';if(r==='products')stock.status=params.get('status')||'';document.title=ui(nav.find(x=>x[0]===route)[1])+' · Ledge';document.querySelectorAll('[data-route]').forEach(el=>el.dataset.route===route?el.setAttribute('aria-current','page'):el.removeAttribute('aria-current'));refresh(); if(params.has('o')&&r==='orders')orderDetail(+params.get('o'));else if(params.has('p')&&r==='products')productDetail(+params.get('p'));else closePanel(false);}
function orderTable(rows,compact=false){return table([compact?'Order':'<button data-act="sort" data-value="date">Order ⇅</button>','Customer','Channel','Items','Status',compact?'Total':'<button data-act="sort" data-value="total">⇅ Total</button>'],rows.map(o=>'<tr data-motion-row="order-'+o.id+'"><td><button class="link" data-act="order" data-value="'+o.id+'">#'+o.id+'</button><br><small>'+when(o.date)+'</small></td><td><span class="person">'+avatar(o.customer)+e(o.customer)+'</span></td><td>'+channel(o.channel)+'</td><td><span class="row"><span class="itemstack">'+o.lines.slice(0,3).map(thumb).join('')+'</span><small>'+units(o)+' item'+(units(o)===1?'':'s')+'</small></span></td><td>'+status(o.status)+'</td><td class="numeric">'+money(o.total)+'</td></tr>').join('')||empty('No orders match. '+btn('Clear the filter','clear-orders'),6),'Orders, newest first')}
function orders(){const wait=pending(),td=db.orders.filter(o=>today(o.date)),s=metrics(db.orders,7),r=metrics(db.orders,30).returns,old=wait.at(-1), visible=filterOrders(db.orders,filters);return intro('Sales','Orders',number(db.orders.length)+' orders in this workspace',btn('Export CSV','csv','','download')+link('New sale','register','primary','plus'))+cards([['To ship',wait.length,old?'Oldest waiting since '+when(old.date):'Nothing waiting','#orders?status=To+ship'],['Orders today',td.length,td.filter(o=>o.channel==='Online').length+' online · '+td.filter(o=>o.channel==='In store').length+' in store'],['Net sales, 7 days',money(s.net,true),s.sales.length+' orders · '+s.units+' units'],['Refunds, 30 days',r.length,money(sum(r,o=>o.total),true)+' returned']])+'<section class="surface"><div class="tools">'+seg([['','All'],'To ship','Completed','Refunded'],filters.status,'order-filter','Order status')+'<select id="channel" aria-label="Channel">'+opts([['','All channels'],'In store','Online'],filters.channel)+'</select><input type="search" id="order-search" aria-label="Filter orders" placeholder="Order, customer or product" value="'+e(filters.search)+'"></div>'+orderTable(visible.slice(0,limit))+'<div class="foot"><small>Showing '+Math.min(limit,visible.length)+' of '+number(visible.length)+'</small>'+(visible.length>limit?btn('Show more','more'):'')+'</div></section>'}
const bars=(values,legend='')=>{const max=Math.max(1,...values.map(x=>Math.abs(x[1])));return '<div class="bars" role="img" aria-label="'+e(legend||values.map(x=>x[0]+': '+money(x[1])).join('; '))+'">'+values.map(([label,value],i)=>'<span class="bar '+(i%2?'secondary':'')+'" style="height:'+Math.max(2,Math.abs(value)/max*100)+'%" title="'+e(label+': '+money(value))+'"></span>').join('')+'</div>'}
function grouping(m,key){const counter={};const apply=(o,dir)=>o.lines.forEach(l=>{const label=key==='category'?l.category:l.name;const entry=counter[label]??={qty:0,revenue:0,profit:0,id:l.id};const net=Math.round(l.price*l.qty*(1-o.discount/100));entry.qty+=dir*l.qty;entry.revenue+=dir*net;entry.profit+=dir*(net-(l.recordedCost??l.cost*l.qty))});m.sales.forEach(o=>apply(o,1));m.returns.forEach(o=>apply(o,-1));return Object.entries(counter).sort((a,b)=>b[1].revenue-a[1].revenue)}
function rank(rows){return rows.map(([name,x])=>'<div class="line"><strong>'+e(name)+'</strong><small>'+x.qty+' units</small><b>'+money(x.revenue)+'</b></div>').join('')||'<p class="muted">No sales in this period.</p>'}
function compareChart(days,now){
 const n=days===7?7:15,bucket=days/n;
 const series=[0,days].map(offset=>Array.from({length:n},(_,i)=>metrics(db.orders,bucket,now,offset+(n-1-i)*bucket).net));
 const lo=Math.min(0,...series.flat()),hi=Math.max(1,...series.flat()),x=i=>36+i*504/(n-1),y=v=>158-(v-lo)*132/(hi-lo);
 const points=values=>values.map((v,i)=>x(i).toFixed(1)+','+y(v).toFixed(1)).join(' ');
 const area='36,158 '+points(series[0])+' 540,158';
 return '<figure class="trend"><svg viewBox="0 0 566 189" role="img" aria-label="Net sales, current and previous periods">'+[26,70,114,158].map(g=>'<line x1="36" x2="540" y1="'+g+'" y2="'+g+'" class="trend-grid"/>').join('')+'<polygon class="trend-area" points="'+area+'"/><polyline class="trend-prior" points="'+points(series[1])+'"/><polyline class="trend-current" points="'+points(series[0])+'"/>'+series[0].map((v,i)=>'<circle class="trend-dot" cx="'+x(i)+'" cy="'+y(v)+'" r="4" tabindex="0" aria-label="'+e(money(v))+'"><title>'+e(money(v)+' current · '+money(series[1][i])+' previous')+'</title></circle>').join('')+'<text x="36" y="182">−'+days+' days</text><text x="540" y="182" text-anchor="end">Today</text></svg><figcaption><span><i></i>This period</span><span><i></i>Previous period</span></figcaption></figure>'
}
function categoryChart(m){
 const list=grouping(m,'category'),positive=list.map(([n,v])=>[n,Math.max(0,v.revenue)]),total=sum(positive,x=>x[1]);
 const colors=['#a1d43b','#548cf5','#f4a878','#a48be6'];let stop=0;
 const slices=positive.map(([,v],i)=>{const next=stop+(total?v/total*100:0),piece=colors[i%4]+' '+stop+'% '+next+'%';stop=next;return piece});
 return '<div class="donut-wrap"><div class="donut" role="img" aria-label="Positive net sales by category" style="--pie:'+(total?'conic-gradient('+slices.join(',')+')':'var(--muted-bg)')+'"><strong>'+money(m.net,true)+'</strong></div><div class="donut-labels">'+list.map(([n,v],i)=>'<div class="line"><i style="background:'+colors[i%4]+'"></i><span>'+e(n)+'</span><b>'+money(v.revenue,true)+'</b></div>').join('')+'</div></div>'
}
// View-only routes: no new storage keys, writes, branch assignments or transfer records.
function branchSales(){
 const byCurrency=new Map();
 for(const order of db.orders){
  const currency=order.currency||db.settings.currency;
  if(!byCurrency.has(currency))byCurrency.set(currency,[]);
  byCurrency.get(currency).push(order);
 }
 const rows=[...byCurrency].flatMap(([currency,orders])=>{
  const r=metrics(orders,overviewDays);
  return r.sales.length||r.returns.length?['<tr><td><strong>'+e(currency)+'</strong></td><td>'+number(r.sales.length)+'</td><td>'+number(r.returns.length)+'</td><td class="numeric"><b>'+money(r.net,false,currency)+'</b></td></tr>']:[];
 });
 return intro('Insights','Branch sales','Sales reporting is separate from inventory transfers.',link('Orders','orders','','receipt'))+
 '<section class="surface panelpad"><div class="metric-strip-title"><h2>Recorded sales in this browser</h2>'+
 seg([[7,'7D'],[30,'30D'],[90,'90D']],overviewDays,'overview-days','Sales period')+'</div>'+
 '<p class="muted">Existing orders are not linked to branches in this preview. Totals below are not branch totals.</p>'+
 table(['Currency','Sales','Returns','Net sales'],rows.join('')||empty('No sales or returns were recorded in this period.',4),'Recorded sales in this browser')+'</section>';
}
function stockTransfers(){
 return intro('Inventory','Stock transfers','Transfers do not appear in sales reports.',link('Stock','products','','cube'))+
 '<section class="surface panelpad"><h2>Warehouse movement</h2>'+
 '<p class="empty">This preview has no warehouse transfer records or connected warehouse source.</p></section>';
}
function overview(){const td=db.orders.filter(o=>today(o.date)),t=td.filter(o=>o.status!=='Refunded'),net=sum(t,o=>o.net),m=metrics(db.orders,overviewDays),prior=metrics(db.orders,overviewDays,Date.now(),overviewDays),m30=metrics(db.orders,30);return intro('Good morning, Noor','Overview','',link('Branch sales','branch-sales','','chart')+link('Restock','products?status=Low','','cube')+link('Open register','register','primary','plus'))+cards([['Sales today',money(net,true),Math.round(net/(db.settings.goal*100||1)*100)+'% of goal'],['Orders today',td.length,'Across all channels'],['Average order',money(t.length?Math.round(net/t.length):0,true),'Net of refunds'],['Units sold today',sum(t,units),'Net of refunds'],['Stock value',money(sum(db.products,p=>p.stock*p.cost),true),'At current unit cost']],5)+operationalCards()+'<div class="twocol"><section class="surface panelpad"><div class="row" style="justify-content:space-between"><h2>Net sales</h2>'+seg([[7,'7D'],[30,'30D'],[90,'90D']],overviewDays,'overview-days','Sales period')+'</div><p>'+money(m.net,true)+' <small>This period · '+money(prior.net,true)+' previous</small></p>'+compareChart(overviewDays,Date.now())+'</section><section class="surface panelpad"><h2>Sales by category</h2><small>Last 30 days</small>'+categoryChart(m30)+'</section></div><div class="twocol"><section class="surface panelpad"><h2>Best sellers</h2>'+rank(grouping(m30,'name').sort((a,b)=>b[1].qty-a[1].qty).slice(0,5))+'</section><section class="surface panelpad"><h2>Running low</h2>'+low().map(p=>'<div class="line"><a href="#products?p='+p.id+'">'+e(p.name)+'</a><b>'+p.stock+' left</b></div>').join('')+link('All stock','products?status=Low')+'</section></div><section class="surface"><div class="tools"><h2>Latest orders</h2>'+link('All orders','orders')+'</div>'+orderTable(db.orders.slice(0,5),true)+'</section>'}
function ticketLines(){return Object.entries(reg.cart).map(([id,qty])=>({...db.products.find(p=>p.id===+id),qty})).filter(l=>l.id)}
function opsCounts(){
 const tickets=Object.values(db.restaurant.drafts||{});
 const lines=tickets.flatMap(x=>Object.values(x.lines||{}));
 return {tables:db.restaurant.tables.filter(t=>tickets.some(x=>x.key===t.id)).length, pending:sum(lines.filter(l=>l.state==='New'||l.state==='Preparing'),l=>l.qty),ready:sum(lines.filter(l=>l.state==='Ready'),l=>l.qty), shortage:db.products.filter(p=>p.stock<=0).length};
}
function operationalCards(){
 const a=opsCounts(), shift=activeShift(db);
 return '<div class="metric-strip-title"><h2>Live operations</h2><small>Current branch state · outside the sales period filter</small></div>'+cards([
  ['Occupied tables',a.tables,'Open dine-in tickets','#floor'],
  ['Kitchen in progress',a.pending,'Dishes waiting or preparing','#kitchen'],
  ['Ready to serve',a.ready,'Dishes marked ready','#kitchen'],
  ['Out of stock',a.shortage,'Products at zero or below','#products?status=Out'],
  ['Expected cash',shift?money(shiftReport(db,shift.id).expectedCash,false,shift.currency):'—',shift?'Current shift':'No open shift','#shifts']
 ],5)
}
function registerKpis(lines){
 const saved=db.restaurant.drafts[currentTicket],sent={};
 Object.values(saved?.lines||{}).forEach(l=>sent[l.pid]=(sent[l.pid]||0)+l.qty);
 const un=Math.max(0,sum(lines,l=>Math.max(0,l.qty-(sent[l.id]||0))));
 const list=Object.values(db.restaurant.drafts), floor=opsCounts();
 return '<section aria-label="Register indicators" class="register-kpis">'+[['Ticket items',sum(lines,l=>l.qty),'bag'],['Not sent to kitchen',un,'truck'],['Open tickets',list.filter(d=>Object.keys(d.cart||{}).length).length,'receipt'],['Ready to serve',floor.ready,'chart']].map(([label,val,icon],i)=>'<div class="pos-mini" style="--i:'+i+'">'+I(icon)+'<span>'+label+'</span><strong>'+val+'</strong></div>').join('')+'</section>'
}
function productTile(p,i){
 const pinned=favoriteIds().includes(p.id), disabled=p.stock<1&&db.settings.allowNegativeStock!==true;
 return '<article class="pos-product-frame" style="--i:'+Math.min(i,9)+'"><button type="button" class="product" data-act="qty-plus" data-value="'+p.id+'" '+(disabled?'disabled':'')+'>'+thumb(p)+'<span class="pos-product-copy"><strong>'+e(p.name)+'</strong><small>'+e(p.variant||ui(p.category))+' · '+p.stock+' left</small></span><span class="numeric">'+money(p.price)+'</span><span class="pos-add" aria-hidden="true">+</span></button><button type="button" class="pos-star" data-act="favorite" data-value="'+p.id+'" aria-pressed="'+pinned+'" aria-label="'+(pinned?'Remove favorite':'Add favorite')+': '+e(ui(p.name))+'">'+(pinned?'★':'☆')+'</button></article>'
}
function favoritesRail(){
 const rows=favoriteIds().map(id=>db.products.find(p=>p.id===id)).filter(Boolean);
 if(!rows.length)return '';
 return '<section class="favorite-rail"><div class="metric-strip-title"><h2>Quick favorites</h2><small>Tap to add directly to the ticket</small></div><div class="favorite-grid">'+rows.map(p=>'<button type="button" class="btn quick-product" aria-label="Quick add: '+e(ui(p.name))+'" data-act="qty-plus" data-value="'+p.id+'" '+(p.stock<1&&db.settings.allowNegativeStock!==true?'disabled':'')+'>'+thumb(p)+'<span>'+e(p.name)+'</span><b>'+money(p.price)+'</b></button>').join('')+'</div></section>'
}
function register(){const lines=ticketLines(),t=totals(lines,reg.discount,db.settings.tax),items=db.products.filter(p=>(!reg.category||p.category===reg.category)&&[p.name,ui(p.name),p.sku,p.variant].some(v=>v.toLowerCase().includes(reg.search.toLowerCase())));return intro('Restaurant POS','Register','Choose a dish to build the ticket.',link('Floor console','floor','','grid')+btn(showHeld?'Hide held':'Held tickets','held','','receipt'))+(showHeld?heldList():'')+registerShiftStatus()+registerKpis(lines)+'<div class="twocol register-layout"><div class="register-catalog"><div class="register-command surface"><div class="row">'+seg([['dine_in','Dine in'],['takeaway','Takeaway'],['delivery','Delivery']],reg.service,'service-mode','Order type')+'</div><div class="row register-search-row"><input type="search" id="register-search" aria-label="Find a product" placeholder="Name or SKU" value="'+e(reg.search)+'">'+seg([['visual','Cards'],['compact','Compact']],registerDensity,'register-density','Catalog view')+'</div><div class="row">'+seg([['','All'],...menuCategories],reg.category,'reg-category','Product categories')+'</div></div>'+(!reg.search?favoritesRail():'')+'<div class="product-grid register-menu '+(registerDensity==='compact'?'compact-menu':'')+'">'+items.map(productTile).join('')+'</div>'+(items.length?'':'<p class="muted">No products match. '+btn('Show all','reg-clear')+'</p>')+'</div><section class="surface panelpad ticket" id="register-ticket" tabindex="-1"><h2>Ticket</h2><div class="line"><b>'+e(serviceNames[reg.service])+'</b>'+(currentTicket?'<small>'+e(db.restaurant.tables.find(t=>t.id===currentTicket)?.name||currentTicket)+'</small>':reg.service==='dine_in'?link('Choose table','floor'):'')+'</div><label class="form"><span>Customer account</span><select id="customer-account">'+opts([['','No linked account'],...partyList(db,'customer').map(p=>[p.id,partyTitle(p)])],reg.customerId||'')+'</select></label><label class="form"><span>Customer</span><input id="customer" '+(reg.customerId?'readonly':'')+'  placeholder="Customer name (optional)" value="'+e(reg.customer)+'"></label>'+(lines.length?lines.map(l=>'<div class="line" data-ticket-line="'+l.id+'"><span class="person">'+thumb(l)+'<strong>'+e(l.name)+(reg.notes[l.id]?'<br><small>'+e(reg.notes[l.id])+'</small>':'')+'</strong></span><div class="row">'+btn('Note','dish-note','',null,l.id)+btn('−','qty-minus','',null,l.id)+'<span class="qty">'+l.qty+'</span>'+btn('+','qty-plus','',null,l.id)+'</div><b>'+money(l.price*l.qty)+'</b></div>').join(''):'<p class="empty">Tap a product to start a sale</p>')+'<dl class="summary"><dt>Subtotal</dt><dd>'+money(t.subtotal)+'</dd><dt>Discount</dt><dd>'+seg([[0,'None'],...Array.from(new Set([10,15,discountLimit(db.settings)])).filter(x=>x>0&&x<=discountLimit(db.settings)).sort((a,b)=>a-b).map(x=>[x,x+'%'])],reg.discount,'discount','Discount')+'</dd><dt>Discount amount</dt><dd>−'+money(t.reduction)+'</dd><dt>Tax</dt><dd>'+money(t.tax)+'</dd><dt class="total">Total</dt><dd class="total">'+money(t.total)+'</dd></dl>'+(lines.length?'<div class="dialog-actions ticket-ops">'+btn('Hold','hold-ticket')+btn('Send to kitchen','send-ticket','','truck')+(currentTicket&&db.restaurant.tables.some(t=>t.id===currentTicket)&&db.restaurant.drafts[currentTicket]?btn('Move table','move-table','','truck')+btn('Merge tables','merge-tables','','grid'):'')+'</div>':'')+(!lines.length&&currentTicket&&db.restaurant.drafts[currentTicket]?.seatedAt?'<div class="dialog-actions">'+btn('Release empty table','release-table','danger')+'</div>':'')+'<div class="dialog-actions">'+seg(['Card','Cash'],reg.payment,'payment','Payment method')+'<button class="btn lime" data-act="charge" '+(!lines.length?'disabled':'')+'>Charge '+money(t.total)+'</button>'+(lines.length&&t.total>=2?btn('Split','split-payment'):'')+'</div></section></div>'+(lines.length?'<button class="btn lime ticket-jump" data-act="ticket-jump" hidden><span>'+sum(lines,l=>l.qty)+' items</span> <strong>View ticket</strong><span>'+money(t.total)+'</span></button>':'')}
function registerShiftStatus(){
 const a=activeShift(db);
 return '<div class="surface tools shift-banner">'+(a?'<strong>Shift #'+a.id+' · '+e(a.operator)+'</strong>'+link('Cash drawer','shifts'):'<strong>Register closed</strong><small>Open a shift before recording payment.</small>'+btn('Open shift','open-shift','lime'))+'</div>'
}
function shifts(){
 const a=activeShift(db), recent=(db.shifts||[]).filter(x=>x.closedAt!=null);
 const r=a?shiftReport(db,a.id):null;
 return intro('Finance','Shifts & cash drawer','Opening float, cash movements, cash count and printable settlement.',link('Daily close','daily')+(a?btn('Interim X report','shift-report','',null,a.id)+btn('Close shift','close-shift','primary'):btn('Open shift','open-shift','lime','plus')))+
 (r?cards([['Opening float',money(r.float,false,r.currency),e(a.operator)+' · '+when(a.openedAt)],['Cash collected',money(r.cash-r.refCash,false,r.currency),'After refunds'],['Card collected',money(r.card-r.refCard,false,r.currency),'After refunds'],['Expected cash',money(r.expectedCash,false,r.currency),'Includes float and drawer movements']])+
 '<section class="surface panelpad collection-panel"><div class="row"><h2>Cash movements</h2>'+btn('Cash in','cash-move','','plus','in')+btn('Cash out','cash-move','',null,'out')+'</div>'+
 (a.movements.map(m=>'<div class="line"><span>'+e(m.reason)+'<br><small>'+when(m.at)+'</small></span><b>'+(m.direction==='in'?'+':'−')+money(m.amount,false,a.currency)+'</b></div>').join('')||'<p class="muted">No drawer movements yet.</p>')+'</section>':'<section class="surface panelpad collection-panel"><h2>No open shift</h2><p class="muted">Open a shift to record sales, refunds, and cash movements.</p></section>')+
 '<section class="surface"><div class="tools"><h2>Closed shifts</h2></div>'+table(['Shift','Cashier','Closed','Expected','Counted','Variance','Report'],recent.map(x=>{const z=x.snapshot;return '<tr><td>#'+x.id+'</td><td>'+e(x.operator)+'</td><td>'+when(x.closedAt)+'</td><td>'+money(z.expectedCash,false,z.currency)+'</td><td>'+money(z.counted,false,z.currency)+'</td><td>'+money(z.variance,false,z.currency)+'</td><td>'+btn('View Z report','shift-report','',null,x.id)+'</td></tr>'}).join('')||empty('No shifts have been closed.',7),'Closed shifts')+'</section>';
}
function dailyTotals(report){
 return report.totals.map(c=>{
  const m=n=>money(n,false,c.currency);
  const pairs=[['Shifts',c.shiftCount],['Sales',c.orders],['Refunds',c.refundCount],['Cash sales',m(c.cash)],['Card sales',m(c.card)],['Cash refunds',m(c.refCash)],['Card refunds',m(c.refCard)],['Net collections',m(c.net)],['Opening floats',m(c.float)],['Cash in',m(c.paidIn)],['Cash out',m(c.paidOut)],['Expected cash',m(c.expectedCash)],['Counted cash',m(c.counted)],['Cash variance',m(c.variance)]];
  return '<section class="daily-summary"><h3>'+e(c.currency)+'</h3><dl class="summary">'+pairs.map(([k,v])=>'<dt>'+k+'</dt><dd>'+v+'</dd>').join('')+'</dl>'+
  (Object.keys(c.channels).length?'<h4>Gross received by order type</h4><dl class="summary">'+Object.entries(c.channels).map(([key,x])=>'<dt>'+e(serviceNames[key]||key)+'</dt><dd>'+m(x)+'</dd>').join('')+'</dl>':'')+'</section>'
 }).join('');
}
function daily(){
 const report=dailyReport(db,daySelected), saved=report.closedAt!=null;
 const action=saved?btn('View saved report','day-report','primary')+btn('Export CSV','day-export','','download'):report.pending===0&&report.shiftRows.length?btn('Close this day','day-close','primary'):'';
 return intro('Finance','Daily close','Business date follows the Cairo time zone. Sales stay with the date the shift was opened.',link('Shifts','shifts')+action)+
 '<section class="surface panelpad collection-panel"><div class="row"><label for="business-day">Business date</label><select id="business-day">'+opts(dailyDates(db),daySelected)+'</select>'+status(saved?'Completed':report.pending?'Open shifts':'Draft')+'</div>'+
 (saved?'<p class="muted">Saved by '+e(report.closedBy)+' · '+when(report.closedAt)+'. This report will not change.</p>':report.pending?'<p class="muted">'+report.pending+' unfinished shift'+(report.pending===1?'':'s')+'; totals below include only closed shifts. Close the remaining shifts before finalizing.</p>':'<p class="muted">Review the saved shift reports before closing this business date. Drawer figures are sums across the included shifts.</p>')+
 (report.totals.length?'<div class="daily-grid">'+dailyTotals(report)+'</div>':'<p class="empty">No closed shifts for this date.</p>')+'</section>'+
 '<section class="surface"><div class="tools"><h2>Included shifts</h2></div>'+table(['Shift','Cashier','Closed','Currency','Net collections','Expected','Counted','Variance'],report.shiftRows.map(x=>'<tr><td><button type="button" class="link" data-act="shift-report" data-value="'+x.id+'">#'+x.id+'</button></td><td>'+e(x.operator)+'</td><td>'+when(x.endedAt)+'</td><td>'+e(x.currency)+'</td><td>'+money(x.net,false,x.currency)+'</td><td>'+money(x.expected,false,x.currency)+'</td><td>'+money(x.counted,false,x.currency)+'</td><td>'+money(x.variance,false,x.currency)+'</td></tr>').join('')||empty('No shifts are included yet.',8),'Included shifts')+'</section>';
}
function showDayReport(date){
 const r=dailyReport(db,date);
 if(r.closedAt==null)return;
 show('Daily close · '+e(date),'<div class="receipt"><p>Saved by '+e(r.closedBy)+' · '+when(r.closedAt)+' · '+e(businessZone)+'</p>'+dailyTotals(r)+(r.note?'<p>'+e(r.note)+'</p>':'')+'</div><div class="dialog-actions">'+btn('Print','do-print','lime')+btn('Export CSV','day-export','','download')+'</div>');
}
function exportDaily(){
 const r=dailyReport(db,daySelected);if(r.closedAt==null){notify('Close the business day before exporting the final report.');return}
 const values=[['Business date','Currency','Shifts','Sales','Refunds','Cash sales','Card sales','Cash refunds','Card refunds','Cash in','Cash out','Expected cash','Counted cash','Cash variance','Net collections'],...r.totals.map(c=>[r.date,c.currency,c.shiftCount,c.orders,c.refundCount,...[c.cash,c.card,c.refCash,c.refCard,c.paidIn,c.paidOut,c.expectedCash,c.counted,c.variance,c.net].map(n=>(n/100).toFixed(2))])];
 download('daily-close-'+r.date+'.csv','\ufeff'+values.map(row=>row.join(',')).join('\r\n'),'text/csv;charset=utf-8');
}
function showShiftForm(type,value){
 const a=activeShift(db), cash=field('amount',type==='open-shift'?'Opening cash':type==='close-shift'?'Counted cash':'Amount','text',type==='open-shift'?'0.00':'','required inputmode="decimal" maxlength="14"');
 const form= type==='open-shift'?field('operator','Cashier name','text','','required maxlength="60"')+cash:
  type==='cash-move'?select('direction','Movement',[['in','Cash in'],['out','Cash out']],value)+cash+field('reason','Reason','text','','required maxlength="120"'):
  cash+field('note','Closing note (required if cash differs)','text','','maxlength="120"')+'<p class="wide muted">Expected cash: '+(a?money(shiftReport(db,a.id).expectedCash,false,a.currency):'—')+'. The final figures are saved at closing.</p>';
 const title=type==='open-shift'?'Open shift':type==='cash-move'?'Record cash movement':'Close shift';
 if(type!=='open-shift'&&!a){notify('No shift is open.');return}
 show(title,'<form class="form" id="panel-form">'+form+'<div class="dialog-actions wide">'+btn('Cancel','close')+'<button class="btn lime">'+title+'</button></div></form>',false,{type});
}
function showShiftReport(id){
 const z=shiftReport(db,id), m=v=>money(v,false,z.currency);
 const pairs=[['Opening float',z.float],['Cash sales',z.cash],['Card sales',z.card],['Cash refunds',z.refCash],['Card refunds',z.refCard],['Cash in',z.paidIn],['Cash out',z.paidOut],['Collections net of refunds',z.net],['Expected cash',z.expectedCash],...(z.closedAt==null?[]:[['Counted cash',z.counted],['Cash variance',z.variance]])];
 show((z.closedAt!=null?'Z report':'X report')+' · Shift #'+id,
 '<div class="receipt"><p>'+e(z.operator)+' · Open '+when(z.openedAt)+(z.closedAt!=null?' · Closed '+when(z.closedAt):' · Interim')+'</p><p>'+z.orders+' sales · '+z.refundCount+' refunds</p>'+
 '<dl class="summary">'+pairs.map(([label,amount])=>'<dt>'+label+'</dt><dd>'+m(amount)+'</dd>').join('')+'</dl>'+
 (Object.keys(z.channels).length?'<h3>Sales by service type</h3><dl class="summary">'+Object.entries(z.channels).map(([channel,amount])=>'<dt>'+e(serviceNames[channel]||channel)+'</dt><dd>'+m(amount)+'</dd>').join('')+'</dl>':'')+
 (z.note?'<p>'+e(z.note)+'</p>':'')+'</div><div class="dialog-actions">'+btn('Print','do-print','lime')+btn('Export report','shift-export','',null,id)+'</div>');
}
function heldList(){
 const list=Object.values(db.restaurant.drafts).sort((a,b)=>b.updatedAt-a.updatedAt);
 return '<section class="surface panelpad held-list"><h2>Held tickets</h2>'+(list.map(d=>'<div class="line"><span>'+e(d.table||serviceNames[d.service]||d.key)+' · '+e(d.customer||'Guest')+'</span>'+btn('Open','open-ticket','',null,d.key)+'</div>').join('')||'<p class="muted">No held tickets.</p>')+'</section>';
}
function floor(){
 const tables=activeTables(db);
 const sts=['Available','Occupied','Reserved','Sent','Preparing','Ready','Served'];
 const count=st=>tables.filter(t=>tableState(db,t)===st).length;
 return intro('Service console','Floor plan','Live table states from this browser’s tickets.',link('Bookings & waitlist','bookings')+link('Open register','register','primary','bag'))+
 cards([['Tables',tables.length,'Across '+areas.length+' areas'],['Available',count('Available'),'Ready to seat'],['In service',tables.length-count('Available')-count('Reserved'),'Open restaurant tickets'],['Reserved',count('Reserved'),'Not yet seated']])+
 '<section class="surface floor-surface"><div class="tools">'+seg([['','All areas'],...areas],activeArea,'floor-area','Dining area')+'</div><div class="panelpad"><div class="row floor-legend">'+sts.map(st=>'<span class="floor-tag '+st.toLowerCase()+'">'+st+'</span>').join('')+'</div>'+
 areas.filter(area=>!activeArea||area===activeArea).map(area=>floorArea(area,tables.filter(t=>t.area===area))).join('')+'</div></section>';
}
function floorArea(area,list){
 const edit=editingFloor===area, photo=floorImage(db,area), valid=photo&&imageIsSafe(photo.src)&&photo.ratio>=.2&&photo.ratio<=5;
 const staged=edit||valid||list.some(t=>t.mapX!=null);
 const archived=db.restaurant.tables.filter(t=>t.area===area&&t.archivedAt!=null);
 const marker=(t,i)=>{
  const state=tableState(db,t), ticket=db.restaurant.drafts[t.id];
  const lines=ticket?Object.entries(ticket.cart).flatMap(([id,qty])=>{const p=db.products.find(x=>x.id===+id);return p?[{...p,qty}]:[]}):[];
  const cents=ticket?totals(lines,ticket.discount??0,db.settings.tax).total:null;
  const {x,y}=tablePosition(t,i,list.length);
  return '<button type="button" class="floor-table '+state.toLowerCase()+'" data-act="'+(edit?'floor-marker':'open-table')+'" data-value="'+e(t.id)+'"'+(staged?' style="--x:'+Number(x)+'%;--y:'+Number(y)+'%"':'')+'><span class="floor-sets">'+t.seats+' seats</span><strong>'+e(t.name)+'</strong><span class="floor-tag '+state.toLowerCase()+'">'+state+'</span>'+(cents!==null?'<b>'+e(money(cents))+'</b>':'')+'</button>';
 };
 return '<section class="floor-section"><div class="floor-layout-head"><h2>'+e(area)+'</h2>'+
 btn(edit?'Done editing':'Edit floor image and tables','floor-edit','','',area)+'</div>'+
 (edit?'<div class="floor-editor"><label>Upload floor image <input class="floor-upload" type="file" accept="image/jpeg,image/png,image/webp" data-area="'+e(area)+'" '+(floorUpload?'disabled':'')+'></label>'+
 btn('Add table','floor-add','','',area)+(valid?btn('Remove floor photo','floor-clear-image','danger','',area):'')+
 '<p class="muted">Drag a table to position it, or open its placement settings. Photos are kept in this browser.</p></div>':'')+
 (staged?'<div class="floor-scroll"><div class="floor-stage '+(edit?'floor-editing':'')+'" data-area="'+e(area)+'" style="--image-ratio:'+(valid?Number(photo.ratio):1.75)+'">'+
 (valid?'<img class="floor-photo" alt="" aria-hidden="true" src="'+e(photo.src)+'">':'')+'<div class="floor-pins">'+list.map(marker).join('')+'</div></div></div>':
 '<div class="floor-map">'+list.map(marker).join('')+'</div>')+
 (!list.length?'<p class="muted">No active tables here.</p>':'')+
 (edit&&archived.length?'<details class="floor-archived"><summary>Archived tables</summary>'+archived.map(t=>'<div class="line"><b>'+e(t.name)+'</b>'+btn('Restore table','floor-restore','','',t.id)+'</div>').join('')+'</details>':'')+'</section>';
}
function floorEditor(type,value){
 const t=type==='floor-marker'?activeTables(db).find(x=>x.id===value):null;
 if(type==='floor-marker'&&!t)return;
 const area=t?.area||value;if(editingFloor!==area)return;
 const peers=activeTables(db).filter(x=>x.area===area);
 const location=t?tablePosition(t,peers.indexOf(t),peers.length):null;
 show(t?e(t.name):'Add table','<form id="floor-editor-form" class="form">'+
 (t?field('x','Position from left %','number',Math.round(location.x*10)/10,'required min=0 max=100 step=.1')+field('y','Position from top %','number',Math.round(location.y*10)/10,'required min=0 max=100 step=.1'):
 field('name','Table name','text','','required maxlength="40"')+field('seats','Seats','number',4,'required min=1 max=30 step=1'))+
 '<div class="wide dialog-actions">'+btn('Cancel','close')+(t?btn('Archive table','floor-archive','danger','',t.id):'')+'<button class="btn lime">Save</button></div></form>',false,{type,area,id:t?.id});
}
async function uploadFloor(input){
 const area=input.dataset.area,file=input.files[0];
 if(!file||area!==editingFloor||floorUpload)return;
 const token={};floorUpload=token;input.disabled=true;
 try{const img=await readFloorImage(file);if(floorUpload===token&&editingFloor===area)change(()=>setFloorImage(db,area,img),'Floor photo saved');}
 catch(error){notify(error.message);}
 finally{if(floorUpload===token){floorUpload=null;if(route==='floor')renderPage();}}
}
document.addEventListener('pointerdown',ev=>{
 const pin=ev.target.closest('.floor-editing [data-act=floor-marker]');
 if(!pin||!ev.isPrimary||ev.button!==0)return;
 const area=pin.closest('.floor-stage'),parent=area.querySelector('.floor-pins');
 dragMarker={pin,parent,id:pin.dataset.value,x:ev.clientX,y:ev.clientY,pointer:ev.pointerId,moved:false};
});
document.addEventListener('pointermove',ev=>{
 const d=dragMarker;if(!d||ev.pointerId!==d.pointer||!d.pin.isConnected)return;
 if(!d.moved&&Math.hypot(ev.clientX-d.x,ev.clientY-d.y)<7)return;
 if(!d.moved){d.pin.setPointerCapture(ev.pointerId);d.moved=true;}
 const box=d.parent.getBoundingClientRect();
 d.nextX=Math.max(0,Math.min(100,100*(ev.clientX-box.left)/box.width));
 d.nextY=Math.max(0,Math.min(100,100*(ev.clientY-box.top)/box.height));
 d.pin.style.setProperty('--x',d.nextX+'%');d.pin.style.setProperty('--y',d.nextY+'%');
});
document.addEventListener('pointerup',ev=>{
 const d=dragMarker;if(!d||d.pointer!==ev.pointerId)return;dragMarker=null;if(!d.moved)return;
 skipMarker=d.id;setTimeout(()=>{if(skipMarker===d.id)skipMarker='';},350);
 const scroll=d.parent.closest('.floor-scroll'),old=scroll.scrollLeft,area=editingFloor;
 change(()=>moveTableMarker(db,d.id,d.nextX,d.nextY),'Table position saved');
 [...document.querySelectorAll('.floor-stage')].find(x=>x.dataset.area===area)?.parentElement.scrollTo({left:old});
});
document.addEventListener('pointercancel',()=>{if(dragMarker?.moved)renderPage();dragMarker=null;});
function bookings(){
 const a=arrivals(db), today=businessDay(),visible=a.bookings.filter(x=>showPastArrivals||x.date>=today&&x.status==='Booked').sort((x,y)=>(x.date+x.time).localeCompare(y.date+y.time));
 const waiting=a.waiting.filter(x=>showPastArrivals||x.status==='Waiting'), tableName=id=>db.restaurant.tables.find(t=>t.id===id)?.name||'—';
 const booked=(x)=>'<tr><td><b>'+e(x.name)+'</b></td><td>'+e(x.date)+' · '+e(x.time)+'</td><td>'+x.party+'</td><td>'+e(tableName(x.table))+'</td><td>'+status(x.status)+'</td><td>'+(x.status==='Booked'?btn('Seat','seat-guest','lime',null,x.id)+' '+btn('Cancel','cancel-arrival','danger',null,x.id):x.orderId?link('#'+x.orderId,'orders?o='+x.orderId):'')+'</td></tr>';
 const queued=(x)=>'<tr><td><b>'+e(x.name)+'</b></td><td>'+when(x.createdAt)+'</td><td>'+x.party+'</td><td>'+status(x.status)+'</td><td>'+(x.status==='Waiting'?btn('Seat','seat-guest','lime',null,x.id)+' '+btn('Cancel','cancel-arrival','danger',null,x.id):x.orderId?link('#'+x.orderId,'orders?o='+x.orderId):'')+'</td></tr>';
 return intro('Service console','Bookings & waitlist','Book tables and seat walk-ins with one shared ticket.',btn('New booking','new-booking','primary','plus')+btn('Add walk-in','new-waitlist','','plus'))+
 '<div class="booking-stack"><section class="surface"><div class="tools"><h2>Reservations</h2>'+btn(showPastArrivals?'Hide history':'Show history','arrival-history')+'</div>'+table(['Guest','Date and time','Party size','Table','Status','Actions'],visible.map(booked).join('')||empty('No reservations to show.',6),'Reservations')+'</section>'+
 '<section class="surface"><div class="tools"><h2>Waitlist</h2><small>'+waiting.filter(x=>x.status==='Waiting').length+' waiting</small></div>'+table(['Guest','Joined','Party size','Status','Actions'],waiting.map(queued).join('')||empty('No guests waiting.',5),'Waitlist')+'</section></div>'
}
function arrivalForm(type,id=''){
 const a=arrivals(db), isBooked=id.startsWith('B');const guest=[...a.bookings,...a.waiting].find(x=>x.id===id);
 let title='',fields='';
 if(type==='new-booking'||type==='new-waitlist'){
  title=type==='new-booking'?'New booking':'Add walk-in';
  fields=field('guest','Guest name','text','','required maxlength=60')+field('party','Party size','number',2,'required min=1 max=30 step=1');
  if(type==='new-booking'){
   const choices=activeTables(db).map(x=>[x.id,ui(x.name)+' · '+x.seats+' '+ui('seats')]);
   fields+=field('date','Booking date','date',businessDay(),'required min="'+businessDay()+'"')+field('time','Booking time','time','','required')+
   select('table','Table',choices,choices[0]?.[0])+field('duration','Duration (minutes)','number',90,'required min=15 max=240 step=1');
  }
 }else if(type==='seat-guest'&&guest){
  title='Seat guest';
  if(isBooked){const tbl=db.restaurant.tables.find(x=>x.id===guest.table);fields='<p class="wide">'+e(guest.name)+' · '+e(ui(tbl?.name))+'</p>'}
  else{
   const choices=availableForQueue(db,guest.party).map(t=>[t.id,ui(t.name)+' · '+t.seats+' '+ui('seats')]);
   if(!choices.length){notify('No available table fits this party.');return}
   fields=select('table','Table',choices,choices[0]?.[0]);
  }
 }else if(type==='cancel-arrival'&&guest){title='Cancel guest entry';fields='<p class="wide">'+e(guest.name)+'</p>'}
 if(!title)return;
 const label=type==='seat-guest'?'Seat and open ticket':type==='cancel-arrival'?'Confirm cancellation':'Save';
 show(title,'<form class="form" id="panel-form">'+fields+'<div class="wide dialog-actions">'+btn('Close','close')+'<button class="btn lime">'+label+'</button></div></form>',false,{type,guestId:id})
}
function mergeTablePanel(){
 const src=db.restaurant.drafts[currentTicket];
 if(!src){notify('Hold the latest ticket changes before merging.');return}
 if(JSON.stringify([reg.cart,reg.notes,reg.customer,reg.customerId||'',reg.discount])!==JSON.stringify([src.cart,src.notes,src.customer,src.discount])){notify('Hold the latest ticket changes before merging.');return}
 const choices=db.restaurant.tables.filter(t=>t.id!==currentTicket&&db.restaurant.drafts[t.id]?.service==='dine_in').map(t=>[t.id,ui(t.name)]);
 if(!choices.length){notify('No other saved dine-in ticket is available.');return}
 show('Merge table tickets','<p class="muted">Both tickets become one bill. Existing kitchen lines and their statuses will be preserved.</p><form class="form" id="panel-form">'+select('table','Destination table',choices,choices[0][0])+'<div class="wide dialog-actions">'+btn('Cancel','close')+'<button class="btn lime">Merge tickets</button></div></form>',false,{type:'merge-tables',from:currentTicket});
}
function kitchen(){
 const statuses=['New','Preparing','Ready'], next={New:'Start',Preparing:'Mark ready',Ready:'Serve'};
 const items=Object.values(db.restaurant.drafts).flatMap(d=>Object.values(d.lines||{}).filter(l=>!kitchenStation||l.station===kitchenStation).map(l=>({...l,ticket:d.key,label:d.table||serviceNames[d.service]||d.key})));
 return intro('Service console','Kitchen','Track sent dishes by station.',link('Floor plan','floor'))+'<div class="surface tools">'+seg([['','All stations'],...stations],kitchenStation,'station','Kitchen station')+'</div>'+
 '<div class="kitchen-board">'+statuses.map(st=>'<section class="surface panelpad"><h2>'+st+' <small>'+items.filter(l=>l.state===st).length+'</small></h2>'+items.filter(l=>l.state===st).map(l=>'<article class="kds-ticket"><div class="line"><b>'+e(l.label)+'</b><small>'+e(l.station)+'</small></div><p>'+l.qty+' × '+e(db.products.find(x=>x.id===l.pid)?.name||'Dish')+'</p>'+(l.note?'<p class="muted">'+e(l.note)+'</p>':'')+btn(next[st],'advance-dish',st==='Ready'?'lime':'',null,l.ticket+':'+l.token)+'</article>').join('')+(items.some(l=>l.state===st)?'':'<p class="empty">Nothing here yet.</p>')+'</section>').join('')+'</div>';
}
function openTicket(id){
 if(db.restaurant.tables.some(t=>t.id===id&&t.archivedAt!=null)){notify('Restore this table before using it.');return;}
 const existing=db.restaurant.drafts[id],table=db.restaurant.tables.find(t=>t.id===id);
 if(currentTicket!==id&&Object.keys(reg.cart).length&&!currentTicket&&table&&!existing&&reg.service==='dine_in'){reg.service='dine_in'}
 else if(currentTicket!==id){reg=existing?{...emptyTicket(),...structuredClone(existing)}:{...emptyTicket(),service:table?'dine_in':'takeaway'};}
 currentTicket=id;showHeld=false;location.hash='#register';if(route==='register')renderPage();
}

function products(){const m=metrics(db.orders,30),by=grouping(m,'name');const items=db.products.filter(p=>(!stock.status||(stock.status==='Low'?p.stock>0&&p.stock<=p.reorder:p.stock<=0))&&(!stock.category||p.category===stock.category)&&[p.name,ui(p.name),p.sku,p.variant].some(x=>x.toLowerCase().includes(stock.search.toLowerCase())));return intro('Inventory','Stock',db.products.length+' products · '+low().length+' running low',link('Raw materials','materials')+btn('Count stock','count','','cube')+btn('Add product','add-product','primary','plus'))+cards([['Products',db.products.length,'Across all categories'],['Running low',low().length,'At or below reorder level','#products?status=Low'],['Stock value',money(sum(db.products,p=>p.stock*p.cost),true),'At current product cost'],['On order',sum(db.purchase.filter(p=>p.status==='Sent'),p=>sum(p.items,i=>i.qty)),'Units outstanding']])+'<section class="surface"><div class="tools">'+seg([['','All'],'Low','Out'],stock.status,'stock-filter','Stock status')+'<select id="stock-category" aria-label="Category">'+opts([['','All categories'],...menuCategories],stock.category)+'</select><input id="stock-search" type="search" aria-label="Filter products" placeholder="Name or SKU" value="'+e(stock.search)+'"></div>'+table(['Product','In stock','On order','Sold, 30d','Cover','Price','Margin','Actions'],items.map(p=>{const sold=by.find(x=>x[1].id===p.id)?.[1].qty||0,po=sum(db.purchase.filter(o=>o.status==='Sent'),o=>sum(o.items.filter(i=>i.id===p.id),l=>l.qty));return '<tr data-motion-row="stock-'+p.id+'"><td><span class="person">'+thumb(p)+'<span><button class="link" data-act="product" data-value="'+p.id+'">'+e(p.name)+'</button><br><small>'+e(p.variant)+' · '+e(p.sku)+'</small></span></span></td><td><span class="pill '+(p.stock<=0?'red':p.stock<=p.reorder?'blue':'green')+'">'+p.stock+'</span></td><td>'+po+'</td><td>'+sold+'</td><td>'+(sold>0?Math.ceil(Math.max(0,p.stock)*30/sold)+'d':'—')+'</td><td>'+money(p.price)+'</td><td>'+(p.price?Math.round((p.price-p.cost)/p.price*100):0)+'%</td><td>'+btn('Receive','receive','',null,p.id)+' '+btn('Count','count','',null,p.id)+'</td></tr>'}).join('')||empty('Nothing here. '+btn('Show every product','clear-stock'),8),'Products and stock levels')+'</section>'}
function basisLabel(material){return material.unit==='g'?'kg':material.unit==='ml'?'L':'unit'}
function materialMoney(c,currency){return money(c,false,currency)}
function materials(){
 const l=initializeMaterials(db),currencies=[...new Set(l.items.map(m=>m.currency))];
 return intro('Inventory','Raw materials','Balances and last published cost per purchasing unit.',link('Recipes','recipes')+link('Consumption','consumption')+btn('Add material','add-material','primary','plus'))+
 cards(currencies.map(c=>['Stock value · '+c,materialMoney(sum(l.items.filter(m=>m.currency===c),m=>Math.round(m.quantity*m.price/m.basis)),c),'Valued at the latest recorded cost']),Math.min(4,currencies.length))+
 '<section class="surface">'+table(['Material','Balance','Latest price','Actions'],l.items.map(m=>'<tr><td><b>'+e(m.name)+'</b></td><td>'+number(m.quantity)+' '+e(m.unit)+'</td><td>'+materialMoney(m.price,m.currency)+' / '+basisLabel(m)+'</td><td>'+btn('Receive','receive-material','',null,m.id)+'</td></tr>').join(''),'Raw material balances')+'</section>';
}
function recipes(){
 const l=initializeMaterials(db);
 return intro('Inventory','Product recipes','Quantity per serving in grams, millilitres, or pieces.',link('Raw materials','materials')+link('Consumption','consumption'))+
 '<section class="surface">'+table(['Product','Recipe','Actions'],db.products.map(p=>{
 const entries=Object.entries(l.recipes[p.id]||{});
 return '<tr><td><b>'+e(p.name)+'</b></td><td>'+(entries.length?entries.map(([id,qty])=>{const m=l.items.find(x=>x.id===id);return e(m?.name||id)+' '+qty+' '+e(m?.unit||'')}).join(' · '):'Not configured')+'</td><td>'+btn('Edit recipe','edit-recipe','',null,p.id)+'</td></tr>';
 }).join('')||empty('Add a product before creating a recipe.',3),'Product recipes')+'</section>';
}
function consumption(){
 let r;try{r=consumptionReport(db,rawFrom,rawTo)}catch{r=null}
 const label=(id,caption,value)=>'<label>'+caption+' <input type="date" id="'+id+'" value="'+e(value)+'"></label>';
 const currencies=[...new Set(r?.rows.map(x=>x.currency)||[])];
 return intro('Insights','Material consumption','Based on saved sales and refunds. Older tickets without a recipe snapshot are not included.',r?.rows.length?btn('Export CSV','consumption-csv','','download'):'')+
 '<section class="surface"><div class="tools">'+label('raw-from','From',rawFrom)+label('raw-to','To',rawTo)+'</div>'+
 (r?currencies.map(c=>'<div class="line panelpad"><strong>Net consumption cost · '+e(c)+'</strong><b>'+materialMoney(sum(r.rows.filter(x=>x.currency===c),x=>x.netCost),c)+'</b></div>').join(''):'')+
 table(['Material','Consumed','Returned','Net quantity','Net cost'],r?r.rows.map(x=>'<tr><td><b>'+e(x.name)+'</b></td><td>'+number(x.soldQty)+' '+e(x.unit)+'</td><td>'+number(x.returnedQty)+' '+e(x.unit)+'</td><td>'+number(x.netQty)+' '+e(x.unit)+'</td><td>'+materialMoney(x.netCost,x.currency)+'</td></tr>').join('')||empty('No recorded ingredient movement for this period.',5):empty('Choose a valid date range.',5),'Recorded raw material consumption')+'</section>';
}
function exportConsumption(){
 const values=[['Material','Unit','Consumed','Returned','Net quantity','Currency','Net cost'],...consumptionReport(db,rawFrom,rawTo).rows.map(x=>[x.name,x.unit,x.soldQty,x.returnedQty,x.netQty,x.currency,(x.netCost/100).toFixed(2)])];
 const q=v=>{const s=String(v);return '"'+((typeof v==='string'&&/^\s*[=+@-]/.test(s))?"'":'')+s.replaceAll('"','""')+'"'};
 download('consumption-'+rawFrom+'-'+rawTo+'.csv','\ufeff'+values.map(r=>r.map(q).join(',')).join('\r\n'),'text/csv;charset=utf-8');
}
function materialForm(type,v){
 const ledger=initializeMaterials(db),item=ledger.items.find(m=>m.id===v), p=db.products.find(p=>p.id===+v);
 let title,html;
 if(type==='add-material'){title='Add material';html=field('name','Material name','text','','required maxlength=70')+select('unit','Quantity unit',[['g','Grams (price per kg)'],['ml','Millilitres (price per L)'],['unit','Piece (price per unit)']],'g')+field('quantity','Opening quantity','number',0,'required min=0 step=1')+field('price','Price per purchasing unit','number',0,'required min=0 step=.01')}
 if(type==='receive-material'&&item){title='Receive '+e(item.name);html=field('quantity','Received quantity ('+item.unit+')','number','','required min=1 step=1')+field('price','New price per '+basisLabel(item),'number',item.currency===db.settings.currency?(item.price/100).toFixed(2):'','required min=0 step=.01')+field('reference','Delivery note / reference','text','','maxlength=80')}
 if(type==='edit-recipe'&&p){title='Recipe · '+e(p.name);html='<p class="wide muted">Enter the quantity used per serving. Zero removes an ingredient.</p>'+ledger.items.map(m=>field('m-'+m.id,e(m.name)+' ('+e(m.unit)+')','number',ledger.recipes[p.id]?.[m.id]||0,'required min=0 step=1')).join('')}
 if(title)show(title,'<form class="form" id="panel-form">'+html+'<div class="wide dialog-actions">'+btn('Cancel','close')+'<button class="btn lime">Save</button></div></form>',false,{type,materialKey:v});
}
function purchasing(){const rows=db.purchase.filter(p=>purchaseFilter==='All'||(purchaseFilter==='Open'?p.status!=='Received':p.status==='Received'));return intro('Inventory','Purchasing','Manage restocks and supplier orders',btn('New purchase order','new-po','primary','plus')+link('Supplier accounts','accounts'))+'<div class="twocol"><section class="surface"><div class="tools"><h2>Purchase orders</h2>'+seg(['Open','Received','All'],purchaseFilter,'po-filter','Purchase status')+'</div>'+table(['Order','Supplier','Status','Cost'],rows.map(p=>'<tr data-motion-row="purchase-'+p.id+'"><td><button class="link" data-act="po" data-value="'+p.id+'">PO-'+p.id+'</button><br><small>'+when(p.date)+'</small></td><td>'+e(p.supplier)+'</td><td>'+status(p.status)+'</td><td>'+money(sum(p.items,i=>i.qty*i.cost),false,p.currency)+'</td></tr>').join('')||empty('No purchase orders here.',4),'Purchase orders')+'</section><section class="surface panelpad"><h2>Suppliers</h2><small>Spend, last 90 days</small>'+suppliers.map(s=>'<div class="line" id="supplier-'+suppliers.indexOf(s)+'"><strong>'+e(s)+'</strong>'+money(sum(db.purchase.filter(p=>p.supplier===s&&p.status==='Received'&&p.receivedAt>Date.now()-90*day),p=>sum(p.items,i=>i.qty*i.cost)))+'</div>').join('')+'</section></div>'}
function collectionPanel(period){
 const cashCard=['Cash','Card'];
 const value=(orders,method)=>sum(orders,o=>sum((o.payments||[{method:o.payment,amount:o.total}]).filter(p=>p.method===method),p=>p.amount));
 return '<section class="surface panelpad collection-panel"><h2>Collections by payment method</h2><small>Amounts actually recorded, including tax, less refunds in this period.</small>'+
 cashCard.map(method=>'<div class="line"><span>'+method+'</span><b>'+money(value(period.sales,method)-value(period.returns,method))+'</b></div>').join('')+'</section>';
}
function reports(){const p=metrics(db.orders,reportWeeks*7),by=grouping(p,'name'),hours=Array(24).fill(0);p.sales.filter(o=>o.channel==='In store').forEach(o=>hours[new Date(o.date).getHours()]++);const max=Math.max(1,...hours);return intro('Insights','Reports','',seg([[4,'4 weeks'],[12,'12 weeks'],[26,'26 weeks']],reportWeeks,'report-weeks','Report period'))+cards([['Net sales',money(p.net,true),'After discounts and returns'],['Gross profit',money(p.profit,true),'Net sales less cost'],['Margin',(p.net?Math.round(p.profit/p.net*100):0)+'%','Gross profit ÷ sales'],['Units sold',number(p.units),'Net of returns']])+'<div class="twocol"><section class="surface panelpad"><h2>Sales and profit by week</h2><small>Net sales · Gross profit</small>'+bars(Array.from({length:reportWeeks},(_,i)=>{const w=metrics(db.orders,7,Date.now(),7*(reportWeeks-i-1));return [['Week '+(i+1)+' net',w.net],['Week '+(i+1)+' profit',w.profit]]}).flat())+'</section><section class="surface panelpad"><h2>By category</h2><small>Net sales · margin</small>'+rank(grouping(p,'category'))+'</section></div><div class="twocol"><section class="surface panelpad"><h2>When you sell</h2><small>In-store sales by hour</small><p class="heat">'+hours.map((v,i)=>'<span style="--value:'+Math.round(v/max*100)+'" title="'+i+':00 · '+v+' orders"></span>').join('')+'</p><small>Quiet → Busy</small></section><section class="surface panelpad"><h2>Channels</h2>'+['In store','Online'].map(c=>'<div class="line">'+channel(c)+'<b>'+money(metrics(db.orders.filter(o=>o.channel===c),reportWeeks*7).net)+'</b></div>').join('')+'</section></div>'+collectionPanel(p)+'<section class="surface"><div class="tools"><h2>Product performance</h2><small>Sell-through = sold ÷ (sold + left)</small></div>'+table(['Product','Units','Net sales','Profit','Margin','Sell-through'],by.map(([n,x])=>{const stock=db.products.find(p=>p.id===x.id)?.stock||0;return '<tr data-motion-row="performance-'+x.id+'"><td>'+e(n)+'</td><td>'+x.qty+'</td><td>'+money(x.revenue)+'</td><td>'+money(x.profit)+'</td><td>'+(x.revenue?Math.round(x.profit/x.revenue*100):0)+'%</td><td>'+(x.qty>0?Math.round(x.qty/(x.qty+stock)*100):0)+'%</td></tr>'}).join('')||empty('No sales in this period.',6),'Product performance for the period')+'</section>'}
function field(name,label,type='text',value='',attrs=''){return '<label>'+label+'<input name="'+name+'" type="'+type+'" value="'+e(value)+'" '+attrs+'></label>'}
function select(name,label,data,value){return '<label>'+label+'<select name="'+name+'">'+opts(data,value)+'</select></label>'}
function customerPage(){
 const choices=[...partyList(db,'customer').map(p=>['account:'+p.id,partyTitle(p)]),...customerNames(db.orders).map(n=>['legacy:'+n,n+' · '+ui('Unlinked name')])];
 const {customer,from,through}=customerFilter;
 const account=customer.startsWith('account:')?findParty(db,'customer',customer.slice(8)):null;
 const name=account?.name??(customer.startsWith('legacy:')?customer.slice(7):'');
 const report=customerHistory(db.orders,name,from,through,account?.id);
 return intro('Sales','Customer history','Linked invoices use the account code. Older unlinked names stay separate.')+
 '<section class="surface panelpad"><form id="customer-history-form" class="form">'+
 '<label>'+e(ui('Customer'))+'<select name="customer" required>'+opts([['','Choose a customer'],...choices],customer)+'</select></label>'+
 '<label>'+e(ui('From'))+'<input name="from" required type="date" value="'+e(from)+'"></label>'+
 '<label>'+e(ui('To'))+'<input name="through" required type="date" value="'+e(through)+'"></label>'+
 '<div class="wide"><button class="btn primary">Show history</button></div></form></section>'+
 (report.totals.length?cards(report.totals.map(([currency,amount])=>['Net invoiced · '+currency,money(amount,false,currency),'Invoices less refunds'])):'')+
 (name?'<section class="surface"><div class="tools"><h2>'+e(name)+'</h2></div>'+
 table(['Date','Activity','Invoice','Amount','Receipt'],report.rows.map(r=>'<tr><td>'+e(when(r.date))+'</td><td>'+e(r.kind)+'</td><td>'+link('#'+r.id,'orders?o='+r.id)+'</td><td>'+e(r.currency?money(r.amount,false,r.currency):(r.amount/100).toFixed(2)+' · '+ui('Currency not recorded'))+'</td><td>'+btn('Print receipt','print','','',r.id)+'</td></tr>').join('')||empty('No activity in this period.',5),'Customer history')+'</section>':'');
}
function settings(){const s=db.settings;return intro('Workspace','Settings','Your shop, your targets, and how Ledge looks.')+'<div class="twocol"><section class="surface panelpad"><h2>Shop</h2><p class="muted">Printed on every receipt.</p><form class="form" id="shop-form">'+field('name','Name','text',s.name,'required maxlength=80')+field('location','Location','text',s.location,'required maxlength=80')+select('currency','Currency',['USD','EGP','EUR','GBP','SAR','AED'],s.currency)+field('tax','Sales tax %','number',s.tax,'required min=0 max=100 step=.01')+field('maxDiscount','Maximum discount %','number',discountLimit(s),'required min=0 max=100 step=.01')+field('goal','Daily goal','number',s.goal,'required min=0 step=.01')+'<div class="wide"><button class="btn primary">Save</button></div></form></section><div class="stack"><section class="surface panelpad"><h2>Appearance</h2><p class="muted">Theme</p>'+seg([['light','Light'],['dark','Dark'],['system','System']],s.theme,'set-theme','Theme')+'<div class="line"><label for="language">Interface language</label><select id="language" aria-label="Interface language">'+opts([['en','English'],['ar','العربية']],s.language||'en')+'</select></div><div class="line"><label for="accent">Accent</label><input id="accent" type="color" value="'+e(s.accent)+'"></div></section><section class="surface panelpad"><h2>Sales and inventory</h2><label class="setting-toggle"><input type="checkbox" id="receipt-auto-print" '+(s.receiptAutoPrint===true?'checked':'')+'> <strong>Open receipt print after payment</strong></label><p class="muted">Uses your browser print dialog. Off by default.</p><label class="setting-toggle"><input type="checkbox" id="negative-stock" '+(s.allowNegativeStock===true?'checked':'')+'> <strong>Allow sales when stock is depleted</strong></label><p class="muted">When enabled, sales can take product and ingredient balances below zero. When off, insufficient stock blocks the sale.</p></section><section class="surface panelpad"><h2>Live orders</h2><p class="muted">Simulate online orders in this browser. No external service is contacted.</p><label><input type="checkbox" id="live-setting" '+(s.live?'checked':'')+' style="height:auto"> Simulate online orders</label></section><section class="surface panelpad"><h2>Your data</h2><p class="muted">Data is stored in this browser. Export a copy any time.</p><div class="row">'+btn('Export data','export-json','','download')+btn('Reset demo data','reset','danger')+'</div></section></div></div>'}
function show(title,html,drawer=false,state={}){clearTimeout(closing);panel.className=drawer?'drawer':'';panel.innerHTML='<button type="button" class="round close" aria-label="Close" data-act="close">'+I('close')+'</button><h2 id="panel-title">'+title+'</h2>'+html;localize(panel);dialogState=state;if(!panel.open)panel.showModal()}
function closePanel(clear=true,immediate=false){if(panel.open&&!panel.classList.contains('leaving')){clearTimeout(closing);if(reduce.matches||immediate)panel.close();else{panel.classList.add('leaving');closing=setTimeout(()=>{panel.close();panel.classList.remove('leaving')},195)}}dialogState=null;if(clear&&/[?&](o|p)=/.test(location.hash)){const [page,q]=location.hash.split('?');const p=new URLSearchParams(q);p.delete('o');p.delete('p');history.replaceState(null,'',page+(p.size?'?'+p:''))}}
panel.addEventListener('cancel',ev=>{ev.preventDefault();closePanel()});
panel.addEventListener('click',ev=>{if(ev.target===panel){const b=panel.getBoundingClientRect();if(ev.clientX<b.x||ev.clientX>b.right||ev.clientY<b.y||ev.clientY>b.bottom)closePanel()}});
const photoFile=async(file)=>{if(!file||!file.size)return '';if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>2000000)throw Error('Choose a PNG, JPEG or WebP under 2 MB.');return await new Promise((yes,no)=>{const reader=new FileReader();reader.onload=()=>yes(reader.result);reader.onerror=no;reader.readAsDataURL(file)})};
function orderDetail(id){const o=db.orders.find(x=>x.id===id);if(!o)return;show('#'+o.id,'<div class="row">'+status(o.status)+'<small>'+when(o.date)+'</small></div><div class="line"><span class="person">'+avatar(o.customer)+'<strong>'+e(o.customer)+'</strong></span>'+channel(o.channel)+'<small>Paid by '+e(o.payment)+(o.shiftId?' · Shift #'+o.shiftId:'')+'</small></div>'+paymentLineDetails(o)+o.lines.map(l=>'<div class="line"><span class="person">'+thumb(l)+'<span><strong>'+e(l.name)+'</strong><br><small>'+l.qty+' × '+money(l.price)+'</small></span></span><b>'+money(l.price*l.qty)+'</b></div>').join('')+'<dl class="summary"><dt>Subtotal</dt><dd>'+money(o.subtotal)+'</dd>'+(o.reduction?'<dt>Discount</dt><dd>−'+money(o.reduction)+'</dd>':'')+'<dt>Tax '+o.taxRate+'%</dt><dd>'+money(o.tax)+'</dd><dt class="total">Total</dt><dd class="total">'+money(o.total)+'</dd><dt>Gross profit</dt><dd>'+money(o.profit)+' · '+(o.net?Math.round(o.profit/o.net*100):0)+'%</dd></dl><div class="timeline"><p><b>'+(o.channel==='Online'?'Placed online':'Sold in store')+'</b><br><small>'+when(o.date)+'</small></p>'+(o.channel==='Online'?'<p><b>Shipped</b><br><small>'+(o.shippedAt?when(o.shippedAt):'Waiting')+'</small></p>':'')+(o.refundAt?'<p><b>Refunded</b><br><small>'+when(o.refundAt)+'</small></p>':'')+'</div><div class="dialog-actions">'+(o.status==='To ship'?btn('Mark as shipped','ship','lime','truck',id):btn('Print receipt','print','',null,id))+(o.status!=='Refunded'?btn('Refund','confirm-refund','danger',null,id):'')+'</div>',true,{type:'order',id})}
function productDetail(id){const p=db.products.find(x=>x.id===id);if(!p)return;const changes=db.counts.filter(c=>c.id===id);show(e(p.name),'<div class="line">'+thumb(p)+'<strong>'+e(p.variant)+'</strong><small>'+e(p.sku)+'</small></div><dl class="summary"><dt>Category</dt><dd>'+e(p.category)+'</dd><dt>In stock</dt><dd>'+p.stock+'</dd><dt>Reorder at</dt><dd>'+p.reorder+'</dd><dt>Supplier</dt><dd>'+e(p.supplier)+'</dd><dt>Price</dt><dd>'+money(p.price)+'</dd><dt>Unit cost</dt><dd>'+money(p.cost)+'</dd></dl><div class="dialog-actions">'+btn('Receive stock','receive','lime',null,id)+btn('Correct the count','count','',null,id)+'</div><h3>Stock adjustments</h3>'+changes.slice(0,12).map(c=>'<div class="line"><small>'+when(c.date)+'</small><b>'+e(c.reason)+'</b>'+c.before+' → '+c.after+'</div>').join(''),true,{type:'product',id})}
function poDetail(id){const p=db.purchase.find(x=>x.id===id);if(!p)return;show('PO-'+id,'<div class="line"><strong>'+e(p.supplier)+'</strong>'+status(p.status)+'</div>'+p.items.map(i=>'<div class="line"><span>'+i.qty+' × '+e(db.products.find(x=>x.id===i.id)?.name||i.id)+'</span><b>'+money(i.cost*i.qty,false,p.currency)+'</b></div>').join('')+'<div class="line"><b>Total cost</b><b>'+money(sum(p.items,i=>i.qty*i.cost),false,p.currency)+'</b></div><div class="dialog-actions">'+(p.status==='Draft'?btn('Send to supplier','po-send','lime','truck',id):p.status==='Sent'?btn('Receive order','po-receive','lime','truck',id):'<small>Received '+when(p.receivedAt)+'</small>')+'</div>',true,{type:'po',id})}
function formPanel(type,id){const p=db.products.find(x=>x.id===id), choices=db.products.map(x=>[String(x.id),x.name+' · '+x.sku]);let title='',content='',actions='';
 if(type==='count'){title=p?'Correct the count':'Count stock';content=(p?'<strong class="wide">'+e(p.name)+'</strong>':select('id','Product',choices,choices[0]?.[0]))+field('qty','Counted on the shelf','number','','required min=0 step=1')+select('reason','Reason',['Cycle count','Damaged items','Manual adjustment'],'Cycle count');actions='<button class="btn primary">Save count</button>'}
 if(type==='receive'){title='Receive stock';content='<strong class="wide">'+e(p.name)+'</strong>'+field('qty','Units arrived','number','','required min=1 step=1')+field('reference','Reference','text','','placeholder="Delivery note" maxlength=60');actions='<button class="btn lime">Add to stock</button>'}
 if(type==='add-product'){title='Add a product';content=field('photo','Photo','file','','accept="image/png,image/jpeg,image/webp"')+field('name','Name','text','','required maxlength=75')+field('variant','Variant','text','','maxlength=35')+select('category','Category',menuCategories,menuCategories[0])+field('price','Price','number','','required min=0 step=.01')+field('cost','Unit cost','number','','required min=0 step=.01')+field('stock','Opening stock','number',0,'required min=0 step=1')+field('reorder','Reorder at','number',0,'required min=0 step=1')+select('supplier','Supplier',[...partyList(db,'supplier').map(p=>['account:'+p.id,partyTitle(p)]),...suppliers.map(n=>['legacy:'+n,n+' · '+ui('Unlinked name')])]);actions='<button class="btn primary">Add product</button>'}
 if(type==='new-po'){title='New purchase order';content=select('supplier','Supplier',[...partyList(db,'supplier').map(p=>['account:'+p.id,partyTitle(p)]),...suppliers.map(n=>['legacy:'+n,n+' · '+ui('Unlinked name')])])+'<div class="wide"><h3>What to order</h3>'+db.products.map(x=>'<label class="line" style="display:flex;justify-content:space-between">'+e(x.name)+' <small>'+money(x.cost)+'</small><input style="width:81px" type="number" name="p'+x.id+'" min="0" step="1" placeholder="0"></label>').join('')+'<div class="line"><b>Total cost</b><b id="po-preview">'+money(0)+'</b></div></div>';actions='<button class="btn" name="mode" value="Draft">Save draft</button><button class="btn lime" name="mode" value="Sent">Send to supplier</button>'}
 show(title,'<form class="form" id="panel-form">'+content+'<div class="wide dialog-actions">'+btn('Cancel','close')+actions+'</div></form>',false,{type,id})
}
function download(filename,data,mime){const u=URL.createObjectURL(new Blob([data],{type:mime}));const a=document.createElement('a');a.href=u;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(u),1500)}
function csv(){const values=[['Order','Date','Customer','Channel','Items','Status','Total','Currency'],...filterOrders(db.orders,filters).map(o=>[o.id,new Date(o.date).toISOString(),o.customer,o.channel,units(o),o.status,(o.total/100).toFixed(2),db.settings.currency])];const esc=x=>{const s=String(x);return '"'+(/^\s*[=+@\-]/.test(s)&&typeof x!=='number'?"'":'')+s.replaceAll('"','""')+'"'};download('ledge-orders.csv','\ufeff'+values.map(r=>r.map(esc).join(',')).join('\r\n'),'text/csv;charset=utf-8')}
function receipt(id){const o=db.orders.find(x=>x.id===id);if(!o)return;const encodedMoney=amount=>o.currency?money(amount,false,o.currency):(amount/100).toFixed(2)+' · '+ui('Currency not recorded');show('Receipt #'+id,'<div class="receipt"><strong>'+e(db.settings.name)+'</strong><p>'+e(db.settings.location)+' · '+when(o.date)+'</p>'+o.lines.map(l=>'<div class="line"><span>'+l.qty+' × '+e(l.name)+'</span><span>'+encodedMoney(l.qty*l.price)+'</span></div>').join('')+'<div class="line"><strong>Total</strong><strong>'+encodedMoney(o.total)+'</strong></div>'+paymentLineDetails(o,encodedMoney)+'</div><div class="dialog-actions">'+btn('Print','do-print','lime')+'</div>',false,{type:'receipt',id})}
function newSale(){currentTicket=null;reg=emptyTicket();location.hash='#register';closePanel();renderPage()}
function globalSearch(q){q=q.trim().toLowerCase();const el=$('#results');if(!q){el.hidden=true;return}const links=db.products.filter(p=>[p.name,ui(p.name),p.sku,p.variant].some(x=>x.toLowerCase().includes(q))).slice(0,5).map(p=>['Product','#products?p='+p.id,p.name]).concat(filterOrders(db.orders,{search:q}).slice(0,4).map(o=>['Order','#orders?o='+o.id,'#'+o.id+' · '+o.customer]),suppliers.filter(s=>s.toLowerCase().includes(q)).map(s=>['Supplier','#purchasing?s='+suppliers.indexOf(s),s]));el.innerHTML=links.map(([kind,url,label])=>'<a href="'+url+'"><small>'+kind+'</small><br>'+e(label)+'</a>').join('')||'<div class="empty">No matches</div>';localize(el);el.hidden=false}
function finishSale(parts){
 const o=change(()=>settleInShift(db,reg,currentTicket,parts),'Sale completed');if(!o)return;
 currentTicket=null;reg=emptyTicket();paymentDraft=null;renderPage();
 if(db.settings.receiptAutoPrint===true){receipt(o.id);requestAnimationFrame(()=>requestAnimationFrame(()=>{if(panel.open&&dialogState?.type==='receipt'&&dialogState.id===o.id)window.print();}));return;}
 show('Sale complete','<p>Order #'+o.id+' · <strong>'+money(o.total)+'</strong></p>'+paymentLineDetails(o)+'<div class="dialog-actions">'+link('View order','orders?o='+o.id,'primary')+btn('Next sale','next-sale')+btn('Print receipt','print','',null,o.id)+'</div>');
}
function paymentLineDetails(o,format=amount=>o.currency?money(amount,false,o.currency):money(amount)){
 const payments=o.payments||[{method:o.payment,amount:o.total}];
 return '<div class="payment-lines"><small>Payment breakdown</small>'+payments.map(x=>'<div class="line"><span>'+e(x.method)+'</span><b>'+format(x.amount)+'</b></div>').join('')+'</div>';
}
function splitPanel(reset=false){
 let total;try{total=ticketTotal(db,reg)}catch(err){notify(err.message);return}if(total<2)return;
 if(reset||!paymentDraft)paymentDraft={ways:2,mode:'equal',methods:[reg.payment,reg.payment]};
 const d=paymentDraft,ways=d.mode==='mixed'?2:d.ways;let parts;
 try{parts=equalShares(total,ways)}catch(err){notify(err.message);return}
 const rows=parts.map((amount,i)=>'<div class="split-row"><strong>Part '+(i+1)+'</strong>'+
 (d.mode==='mixed'&&i===0?'<label>Cash amount<input type="text" name="cash" inputmode="decimal" maxlength="14" required value="'+e(d.cash??(amount/100).toFixed(2))+'"></label>':'<span>'+((d.mode==='mixed'&&i===1)?'<span id="split-card-amount">'+money(total-Math.round(Number(d.cash??(parts[0]/100))*100))+'</span>':money(amount))+'</span>')+
 (d.mode==='mixed'?'<small>'+(i===0?'Cash':'Card')+'</small>':'<label>Method<select name="method'+i+'">'+opts(['Cash','Card'],d.methods[i]||reg.payment)+'</select></label>')+'</div>').join('');
 show('Split payment','<p class="muted">One bill, multiple payments. These payments are recorded in this demo only.</p>'+
 seg([['equal','Equal shares'],['mixed','Cash + card']],d.mode,'split-mode','Split method')+
 (d.mode==='equal'?'<div class="line"><span>Guests</span>'+seg(Array.from({length:Math.min(total,6)-1},(_,i)=>[i+2,String(i+2)]),ways,'split-ways','Number of guests')+'</div>':'')+
 '<form id="panel-form"><div aria-label="Payment parts">'+rows+'</div><div class="line"><strong>Order total</strong><strong>'+money(total)+'</strong></div><div class="dialog-actions">'+btn('Cancel','close')+'<button class="btn lime">Settle bill</button></div></form>',false,{type:'split-payment',total,parts});
}
function moveTablePanel(){
 const source=db.restaurant.drafts[currentTicket],table=db.restaurant.tables.find(t=>t.id===currentTicket);
 if(!source||!table){notify('Hold this table ticket before moving it.');return}
 const dirty=JSON.stringify([reg.cart,reg.notes,reg.customer,reg.customerId||'',reg.discount])!==JSON.stringify([source.cart,source.notes,source.customer,source.customerId||'',source.discount]);
 if(dirty){notify('Hold the latest ticket changes before moving the table.');return}
 const list=activeTables(db).filter(t=>t.id!==table.id&&tableState(db,t)==='Available');
 if(!list.length){notify('No available tables to move to.');return}
 show('Move '+e(table.name),'<p class="muted">Items, notes and kitchen statuses move together. No dishes are sent again.</p><form class="form" id="panel-form">'+select('table','Destination table',list.map(t=>[t.id,t.name+' · '+t.area]),list[0].id)+'<div class="wide dialog-actions">'+btn('Cancel','close')+'<button class="btn lime">Move ticket</button></div></form>',false,{type:'move-table',from:table.id});
}
function run(action,v){const id=+v;switch(action){
 case'order':location.hash='#orders?'+new URLSearchParams({...filters.status&&{status:filters.status},o:id});break;
 case'product':location.hash='#products?'+new URLSearchParams({...stock.status&&{status:stock.status},p:id});break;
 case'order-filter':limit=25;filters.status=v;location.hash=v?'#orders?status='+encodeURIComponent(v):'#orders';break;
 case'stock-filter':stock.status=v;location.hash=v?'#products?status='+encodeURIComponent(v):'#products';break;
 case'sort':filters.asc=filters.sort===v?!filters.asc:false;filters.sort=v;renderPage();break;
 case'more':limit+=25;motionHint='more';renderPage();break;
 case'clear-orders':filters={status:'',channel:'',search:'',sort:'date',asc:false};location.hash='#orders';renderPage();break;
 case'clear-stock':stock={status:'',category:'',search:''};location.hash='#products';renderPage();break;
 case'csv':csv();break;
 case'close':closePanel();break;
 case'alerts':{const el=$('#alerts');el.hidden=!el.hidden;$('#results').hidden=true;$('[data-act=alerts]').setAttribute('aria-expanded',!el.hidden);break}
 case'live':liveCount=0;change(()=>db.settings.live=!db.settings.live);break;
 case'theme':change(()=>db.settings.theme=document.documentElement.dataset.theme==='dark'?'light':'dark');break;
 case'set-theme':change(()=>db.settings.theme=v);break;
 case'overview-days':overviewDays=id;renderPage();break;
 case'report-weeks':reportWeeks=id;renderPage();break;
 case'po-filter':purchaseFilter=v;renderPage();break;
 case'reg-category':reg.category=v;renderPage();break;
 case'register-density':registerDensity=v;renderPage();break;
 case'favorite':{const list=favoriteIds();change(()=>db.settings.posFavorites=list.includes(id)?list.filter(x=>x!==id):[...list,id]);break;}
 case'reg-clear':reg.category='';reg.search='';renderPage();break;
 case'qty-plus':case'qty-minus':{const p=db.products.find(x=>x.id===id),qty=(reg.cart[id]||0)+(action==='qty-plus'?1:-1);if(db.settings.allowNegativeStock!==true&&qty>p.stock){notify('Not enough stock.');break}if(qty<Object.values(db.restaurant.drafts[currentTicket]?.lines||{}).filter(l=>l.pid===id).reduce((n,l)=>n+l.qty,0)){notify('Sent dishes cannot be removed here.');break}ticketFx={id,first:!reg.cart[id]};if(qty<=0)delete reg.cart[id];else reg.cart[id]=qty;renderPage();break}
 case'discount':try{reg.discount=validateDiscount(db.settings,id);renderPage();}catch(err){notify(err.message);}break;
 case'payment':reg.payment=v;renderPage();break;
 case'open-shift':case'cash-move':case'close-shift':showShiftForm(action,v);break;
 case'add-material':case'receive-material':case'edit-recipe':materialForm(action,v);break;
 case'consumption-csv':exportConsumption();break;
 case'shift-report':showShiftReport(id);break;
 case'day-report':showDayReport(daySelected);break;
 case'day-export':exportDaily();break;
 case'day-close':show('Close '+e(daySelected),' <p class="muted">This saves the day’s figures and prevents another shift from opening for that business date.</p><form class="form" id="panel-form">'+field('operator','Closed by','text','','required maxlength="60"')+field('note','Note (required if cash differs)','text','','maxlength="120"')+'<div class="wide dialog-actions">'+btn('Cancel','close')+'<button class="btn lime">Confirm day close</button></div></form>',false,{type:'close-day',date:daySelected});break;
 case'shift-export':{const report=shiftReport(db,id);download('shift-'+id+'.json',JSON.stringify(report,null,2),'application/json');break;}
 case'charge':if(!activeShift(db))showShiftForm('open-shift');else finishSale();break;
 case'split-payment':if(!activeShift(db))showShiftForm('open-shift');else splitPanel(true);break;
 case'split-mode':paymentDraft.mode=v;if(v==='equal')paymentDraft.ways=2;splitPanel();break;
 case'split-ways':paymentDraft.ways=id;splitPanel();break;
 case'move-table':moveTablePanel();break;
 case'merge-tables':mergeTablePanel();break;
 case'new-booking':case'new-waitlist':case'seat-guest':case'cancel-arrival':arrivalForm(action,v);break;
 case'arrival-history':showPastArrivals=!showPastArrivals;renderPage();break;
 case'release-table':if(change(()=>releaseEmptyTable(db,currentTicket),'Empty table released')){currentTicket=null;reg=emptyTicket();location.hash='#floor';}break;
 case'next-sale':newSale();break;
 case'floor-edit':editingFloor=editingFloor===v?'':v;renderPage();break;
 case'floor-clear-image':if(v===editingFloor)change(()=>setFloorImage(db,v,null),'Floor photo removed');break;
 case'floor-add':floorEditor(action,v);break;
 case'floor-marker':if(skipMarker!==v)floorEditor(action,v);break;
 case'floor-archive':if(change(()=>{if(currentTicket===v&&Object.keys(reg.cart).length)throw Error('Finish the open order or booking before archiving this table.');return archiveTable(db,v);},'Table archived')){if(currentTicket===v){currentTicket=null;reg=emptyTicket();}closePanel(true,true);}break;
 case'floor-restore':change(()=>archiveTable(db,v,false),'Table restored');break;
 case'floor-area':activeArea=v;renderPage();break;
 case'station':kitchenStation=v;renderPage();break;
 case'held':showHeld=!showHeld;renderPage();break;
 case'open-table':case'open-ticket':openTicket(v);break;
 case'service-mode':if(currentTicket&&db.restaurant.tables.some(t=>t.id===currentTicket)&&v!=='dine_in'){notify('Keep this table ticket in dine-in mode.');break}reg.service=v;renderPage();break;
 case'hold-ticket':case'send-ticket':{
  if(reg.service==='dine_in'&&!currentTicket){notify('Choose a table before saving the ticket.');location.hash='#floor';break}
  const k=change(()=>holdTicket(db,reg,currentTicket,action==='send-ticket'),action==='send-ticket'?'Ticket sent to kitchen':'Ticket held');
  if(k){currentTicket=k;renderPage()}break;
 }
 case'advance-dish':{const [k,token]=v.split(':');change(()=>advanceDish(db,k,token),'Kitchen status updated');break}
 case'dish-note':{const dish=db.products.find(p=>p.id===id);if(dish)show('Dish note','<form class="form" id="panel-form">'+field('note','Note to the kitchen','text',reg.notes[id]||'','maxlength=120')+'<div class="wide dialog-actions">'+btn('Cancel','close')+'<button class="btn lime">Save note</button></div></form>',false,{type:'dish-note',id});break}
 case'ticket-jump':{const ticket=$('#register-ticket');ticket.focus({preventScroll:true});ticket.scrollIntoView({behavior:reduce.matches?'instant':'smooth',block:'start'});break}
 case'ship':if(change(()=>{const o=db.orders.find(x=>x.id===id);if(o?.status!=='To ship')throw Error('Only orders waiting to ship can be completed.');o.status='Completed';o.shippedAt=Date.now();return o},'Order marked as shipped',true))orderDetail(id);break;
 case'confirm-refund':show('Refund order #'+id+'?','<p>Items will be returned to stock. This does not contact a payment provider.</p><div class="dialog-actions">'+btn('Keep it','cancel-refund','',null,id)+btn('Confirm','refund','danger',null,id)+'</div>');break;
 case'cancel-refund':orderDetail(id);break;
 case'refund':if(change(()=>refundInShift(db,id),'Order refunded',true))orderDetail(id);break;
 case'print':receipt(id);break;
 case'do-print':window.print();break;
 case'count':case'receive':case'add-product':case'new-po':formPanel(action,id);break;
 case'po':poDetail(id);break;
 case'po-send':if(change(()=>{const p=db.purchase.find(x=>x.id===id);p.status='Sent';return p},'Order marked as sent locally',true))poDetail(id);break;
 case'po-receive':if(change(()=>receivePO(db,id),'Purchase order received',true))poDetail(id);break;
 case'export-json':download('ledge-backup.json',JSON.stringify(db,null,2),'application/json');break;
 case'reset':show('Reset the demo shop?','<p>This replaces your browser’s sales, products, counts and purchase orders with the original sample data. Export a copy first if you need it.</p><div class="dialog-actions">'+btn('Keep my changes','close')+btn('Reset','reset-confirm','danger')+'</div>');break;
 case'reset-confirm':if(change(()=>{const lang=db.settings.language;db=restaurantSeed();db.settings.language=lang||'en';currentTicket=null;reg=emptyTicket();return true},'Demo data restored',true))closePanel();break;
 case'undo':if(undo){const old=undo;change(()=>{db=old;return true},'Change undone');closePanel()}break;
}}
document.addEventListener('click',ev=>{const el=ev.target.closest('[data-act]');if(el){ev.preventDefault();run(el.dataset.act,el.dataset.value||'');return}const a=ev.target.closest('a[href^="#"]');if(a&&a.closest('#results,#alerts')){$('#results').hidden=true;$('#alerts').hidden=true;$('#global').value=''}if(!ev.target.closest('.searchwrap'))$('#results').hidden=true;if(!ev.target.closest('.alerts,[data-act=alerts]')){$('#alerts').hidden=true;$('[data-act=alerts]').setAttribute('aria-expanded','false')}});
document.addEventListener('input',ev=>{const x=ev.target;switch(x.id){case'global':globalSearch(x.value);break;case'order-search':filters.search=x.value;limit=25;renderPage();break;case'stock-search':stock.search=x.value;renderPage();break;case'register-search':reg.search=x.value;renderPage();break;case'customer':reg.customer=x.value;break;default:if(dialogState?.type==='split-payment'&&x.name==='cash'){paymentDraft.cash=x.value;const m=/^\d+(?:\.\d{1,2})?$/.test(x.value)?Math.round(Number(x.value)*100):NaN;const el=$('#split-card-amount');if(el)el.textContent=m>0&&m<dialogState.total?money(dialogState.total-m):'—';}if(x.form?.id==='panel-form'&&dialogState?.type==='new-po')$('#po-preview').textContent=money(sum(db.products,p=>p.cost*(Number(x.form.elements['p'+p.id].value)||0)));}});
document.addEventListener('change',ev=>{const x=ev.target;if(x.matches('.floor-upload')){void uploadFloor(x);return;}switch(x.id){case'channel':filters.channel=x.value;limit=25;renderPage();break;case'stock-category':stock.category=x.value;renderPage();break;case'language':if(['en','ar'].includes(x.value)){change(()=>db.settings.language=x.value);shell();getRoute();const langControl=$('#language');if(langControl)langControl.focus({preventScroll:true})}break;case'receipt-auto-print':change(()=>db.settings.receiptAutoPrint=x.checked,'Receipt print preference saved');break;case'customer-account':{const p=findParty(db,'customer',x.value);reg.customerId=p?.id||'';reg.customer=p?.name||'';renderPage();break;}case'negative-stock':change(()=>db.settings.allowNegativeStock=x.checked,'Stock policy saved');break;case'accent':if(/^#[a-f0-9]{6}$/i.test(x.value))change(()=>db.settings.accent=x.value);break;case'live-setting':change(()=>db.settings.live=x.checked);break;case'business-day':daySelected=x.value;renderPage();break;case'raw-from':if(x.value){rawFrom=x.value;renderPage()}break;case'raw-to':if(x.value){rawTo=x.value;renderPage()}break;default:if(dialogState?.type==='split-payment'&&x.name.startsWith('method'))paymentDraft.methods[Number(x.name.slice(6))]=x.value;}});
document.addEventListener('submit',async ev=>{ev.preventDefault();const f=ev.target, data=new FormData(f), n=name=>Number(data.get(name)), s=name=>String(data.get(name)||'').trim();if(f.id==='floor-editor-form'&&dialogState?.area===editingFloor){const {type,id,area}=dialogState;if(change(()=>type==='floor-marker'?moveTableMarker(db,id,n('x'),n('y')):addFloorTable(db,area,s('name'),n('seats')),type==='floor-marker'?'Table position saved':'Table added'))closePanel(true,true);return;}if(f.id==='party-create'){change(()=>addParty(db,{kind:s('kind'),name:s('name'),contact:s('contact')}),'Account created');return}if(f.id==='supplier-bill'||f.id==='supplier-pay'){const formData={poId:n('purchase'),reference:s('reference'),amount:s('amount')};change(()=>f.id==='supplier-bill'?addSupplierBill(db,formData):paySupplierBill(db,formData),f.id==='supplier-bill'?'Supplier invoice recorded':'Supplier payment recorded');return}if(f.id==='customer-history-form'){const next={customer:s('customer'),from:s('from'),through:s('through')};try{customerHistory([],next.customer,next.from,next.through);customerFilter=next;renderPage();}catch(err){notify(err.message);}return}if(f.id==='shop-form'){if(!s('maxDiscount')||n('maxDiscount')<0||n('maxDiscount')>100){notify('Discount exceeds the allowed limit or is invalid.');return}if(activeShift(db)&&s('currency')!==db.settings.currency){notify('Close the active shift before changing currency.');return}if(!s('name')||!s('location')){notify('Enter a shop name and location.');return}change(()=>Object.assign(db.settings,{name:s('name'),location:s('location'),currency:s('currency'),tax:n('tax'),maxDiscount:n('maxDiscount'),goal:n('goal')}),'Shop settings saved');return}if(f.id!=='panel-form'||!dialogState)return;const {type,id,materialKey,guestId}=dialogState;
 if(['new-booking','new-waitlist','seat-guest','cancel-arrival','merge-tables'].includes(type)){
  const result=change(()=>{
   if(type==='new-booking')return bookTable(db,{name:s('guest'),party:n('party'),table:s('table'),date:s('date'),time:s('time'),duration:n('duration')});
   if(type==='new-waitlist')return queueGuest(db,{name:s('guest'),party:n('party')});
   if(type==='seat-guest')return seatGuest(db,guestId,s('table'));
   if(type==='cancel-arrival')return cancelArrival(db,guestId);
   return mergeTableTickets(db,dialogState.from,s('table'));
  },type==='merge-tables'?'Tickets merged':'Guest entry updated');
  if(result){closePanel(true,type==='seat-guest');if(type==='seat-guest'){currentTicket=null;openTicket(result);}if(type==='merge-tables'){currentTicket=result.key;reg={...emptyTicket(),...result};renderPage()}}
  return;
 }
 if(['add-material','receive-material','edit-recipe'].includes(type)){
  const raw=s('price'),price=/^\d+(?:\.\d{1,2})?$/.test(raw)?Math.round(Number(raw)*100):NaN;
  const result=change(()=>{
   if(type==='add-material')return addMaterial(db,{name:s('name'),unit:s('unit'),quantity:n('quantity'),price});
   if(type==='receive-material')return receiveMaterial(db,materialKey,{quantity:n('quantity'),price,reference:s('reference')});
   return saveRecipe(db,+materialKey,Object.fromEntries(initializeMaterials(db).items.map(m=>[m.id,n('m-'+m.id)])));
  },'Inventory data saved');
  if(result)closePanel();return;
 }
 if(type==='close-day'){
  const date=dialogState.date, closed=change(()=>closeBusinessDay(db,date,{operator:s('operator'),note:s('note')}),'Business day closed');
  if(closed)showDayReport(date);return;
 }
 if(['open-shift','cash-move','close-shift'].includes(type)){
  const raw=s('amount'),cents=/^\d+(?:\.\d{1,2})?$/.test(raw)?Math.round(Number(raw)*100):NaN;
  if(!Number.isSafeInteger(cents)){notify('Enter an amount with up to two decimal places.');return}
  if(type==='open-shift'&&change(()=>openShift(db,{float:cents,operator:s('operator')}),'Shift opened'))closePanel();
  if(type==='cash-move'&&change(()=>addCashMovement(db,{direction:s('direction'),amount:cents,reason:s('reason')}),'Cash movement saved'))closePanel();
  if(type==='close-shift'){
   const report=change(()=>closeShift(db,{counted:cents,note:s('note')}),'Shift closed');
   if(report)showShiftReport(report.shiftId);
  }
  return;
 }

 if(type==='split-payment'){
  let parts;if(paymentDraft.mode==='mixed'){
   const raw=s('cash'),amount=/^\d+(?:\.\d{1,2})?$/.test(raw)?Math.round(Number(raw)*100):NaN;
   if(!(amount>0&&amount<dialogState.total)){notify('Enter a cash amount greater than zero and less than the total.');return}
   parts=[{method:'Cash',amount},{method:'Card',amount:dialogState.total-amount}];
  }else parts=dialogState.parts.map((amount,i)=>({method:s('method'+i),amount}));
  finishSale(parts);return;
 }
 if(type==='move-table'){
  const moved=change(()=>moveTableTicket(db,dialogState.from,s('table')),'Ticket moved to '+(db.restaurant.tables.find(t=>t.id===s('table'))?.name||'table'));
  if(moved){currentTicket=moved.key;reg={...emptyTicket(),...moved};closePanel();renderPage()}return;
 }
 if(type==='dish-note'){reg.notes[id]=s('note');closePanel();renderPage();return}let photo='';if(type==='add-product'){if(!s('name')){notify('Enter a product name.');return}try{photo=await photoFile(data.get('photo'))}catch(err){notify(err.message);return}}const result=change(()=>{
 if(type==='count'||type==='receive'){const p=db.products.find(x=>x.id===(id||n('id'))),before=p.stock;p.stock=type==='count'?n('qty'):p.stock+n('qty');db.counts.unshift({id:p.id,before,after:p.stock,reason:type==='count'?s('reason'):s('reference')||'Stock received',date:Date.now()})}
 if(type==='add-product'){const id=Math.max(0,...db.products.map(p=>p.id))+1;db.products.push({id,sku:'LDG-'+(100+id),name:s('name'),variant:s('variant'),category:s('category'),supplier:s('supplier'),photo,icon:'◈',cost:Math.round(n('cost')*100),price:Math.round(n('price')*100),stock:n('stock'),reorder:n('reorder')})}
 if(type==='new-po'){const supplier=s('supplier'),account=supplier.startsWith('account:')?findParty(db,'supplier',supplier.slice(8)):null;const fallback=supplier.startsWith('legacy:')&&suppliers.includes(supplier.slice(7))?supplier.slice(7):'';if(!account&&!fallback)throw Error('Choose a supplier account or an existing supplier.');const items=db.products.map(p=>({id:p.id,qty:n('p'+p.id),cost:p.cost})).filter(x=>x.qty>0);if(!items.length)throw Error('Select at least one quantity.');db.purchase.unshift({id:Math.max(999,...db.purchase.map(p=>p.id))+1,supplier:account?.name||fallback,...(account?{supplierId:account.id}:{}),currency:db.settings.currency,status:ev.submitter?.value==='Sent'?'Sent':'Draft',date:Date.now(),items})}
 return true},type==='new-po'&&ev.submitter?.value==='Sent'?'Order marked as sent locally':'Saved',true);if(result)closePanel()});
document.addEventListener('keydown',ev=>{if(ev.key==='Escape'){$('#results').hidden=true;$('#alerts').hidden=true;$('[data-act=alerts]').setAttribute('aria-expanded','false');return}if(ev.target.id==='global'&&ev.key==='ArrowDown'&&!$('#results').hidden){ev.preventDefault();$('#results a')?.focus();return}if(ev.target.matches('input, select, textarea')||panel.open||ev.ctrlKey||ev.metaKey||ev.altKey)return;const k=ev.key.toLowerCase();if(k==='/'){ev.preventDefault();$('#global').focus()}else if(k==='n'){ev.preventDefault();newSale()}else if(k==='g')navKey=Date.now();else if(Date.now()-navKey<1500){const m={h:'overview',r:'register',o:'orders',s:'products',p:'purchasing',i:'reports'};if(m[k])location.hash='#'+m[k];navKey=0}});
window.addEventListener('hashchange',()=>{getRoute();const s=new URLSearchParams(location.hash.split('?')[1]).get('s');if(route==='purchasing'&&s!==null)document.getElementById('supplier-'+Number(s))?.scrollIntoView({block:'center'})});
window.addEventListener('storage',ev=>{if(ev.key===key&&ev.newValue)try{const previousLang=db.settings.language;db=JSON.parse(ev.newValue);undo=null;if(previousLang!==db.settings.language){shell();getRoute()}else refresh()}catch{}});
shell();getRoute();
setInterval(()=>{if(!db.settings.live||document.hidden||panel.open||document.activeElement?.matches('input,select,textarea'))return;const items=db.products.filter(p=>p.stock>0);if(!items.length)return;const product=items[Math.floor(Math.random()*items.length)];motionHint='live';liveCount++;const sale={cart:{[product.id]:1},customer:'Online customer',payment:'Card',channel:'Online',service:'delivery'};if(change(()=>withMaterialSale(db,sale,()=>sell(db,sale)),'New online order'))anim($('#live-count'),[{transform:'scale(.7)'},{transform:'scale(1.14)'},{transform:'none'}],{duration:420});else liveCount--;},25000);
