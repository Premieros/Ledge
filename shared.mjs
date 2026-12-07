import {createManagementScreens} from './shared-management.mjs';
import {translateText as ar} from './locale.mjs';
const by=id=>document.getElementById(id), form=by('dispatch');
const management=createManagementScreens(async()=> (await api('/api/distribution')).body.state);
const roles={manager:'مدير',register:'كاشير',kitchen:'مطبخ'};
const stations={Kitchen:'المطبخ',Grill:'الشواية',Bar:'المشروبات'};
const categories={Starters:'مقبلات',Mains:'أطباق رئيسية',Desserts:'حلويات',Drinks:'مشروبات'};
const states={new:'جديد',preparing:'قيد التحضير',ready:'جاهز للتقديم',served:'تم التقديم'};
const labels={overview:['نظرة عامة','تابع الطاولات والطلبات المفتوحة لحظة بلحظة.'],register:['شاشة البيع','اختار الأصناف والطاولة، وابعت الطلب للمطبخ.'],floor:['الصالة','حالة الطاولات من الطلبات المشتركة.'],kitchen:['المطبخ','تابع الأصناف حسب المحطة والحالة.'],warehouse:['تحويلات المخازن','الشحن والاستلام بالمخزون فقط، ولا يُحتسبان بيعًا.'],audit:['سجل الإجراءات','تتبّع إرسال الطلبات وتحضيرها وتقديمها.']};
const options=(v,t)=>new Option(t,v);
const el=(tag,txt,cls)=>{const e=document.createElement(tag);if(txt!=null)e.textContent=txt;if(cls)e.className=cls;return e;};
const btn=(txt,action,cls='btn')=>{const b=el('button',txt,cls);b.type='button';b.onclick=action;return b;};
const set=(id,on)=>{by(id).hidden=!on;};
const format=n=>Number(n).toLocaleString('ar-EG');
const notify=m=>{by('notice').textContent=m||'';};
let user=null,snapshot=null,tag='',generation=0,polling=null,refresh=false,view='',category='',density='cards',cart=new Map(),sending=false,busy=new Set(),faves=[];
const errors={400:'راجع تفاصيل الطلب وحاول مرة أخرى.',401:'راجع بيانات الدخول أو سجّل الدخول من جديد.',403:'الصلاحية غير متاحة لهذا الحساب.',409:'حالة الطلب اتغيّرت. راجع آخر تحديث.',429:'محاولات كتير. استنى شوية وحاول مرة أخرى.'};
function read(k,f){try{return JSON.parse(localStorage.getItem(k))??f;}catch{return f;}}
function write(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch{}}
function getPending(){try{return JSON.parse(sessionStorage.getItem('ledge-shared-pending-'+user?.login)||'null');}catch{return null;}}
let pendingMemory=null;
function savePending(v){pendingMemory=v;try{const k='ledge-shared-pending-'+user.login;if(v)sessionStorage.setItem(k,JSON.stringify(v));else sessionStorage.removeItem(k);}catch{}}
const pending=()=>pendingMemory||getPending();
async function api(path,{data,etag}={}){
 const headers={Accept:'application/json'};
 if(data!==undefined)headers['Content-Type']='application/json';
 if(etag)headers['If-None-Match']=etag;
 let r;try{r=await fetch(path,{method:data===undefined?'GET':'POST',body:data===undefined?undefined:JSON.stringify(data),headers,credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(10000)});}catch{throw Object.assign(Error('الاتصال غير متاح.'),{status:0});}
 if(r.status===304)return {};
 const body=await r.json().catch(()=>({}));
 if(!r.ok)throw Object.assign(Error(errors[r.status]||'لم يكتمل الإجراء. حاول مرة أخرى.'),{status:r.status});
 return {body,tag:r.headers.get('ETag')||''};
}
function activeViews(){
 if(!user)return [];
 return user.role==='kitchen'?['overview','kitchen']:user.role==='manager'?Object.keys(labels):['overview','register','floor','kitchen'];
}
function navigate(){
 if(!user)return;
 const requested=location.hash.slice(1), allowed=activeViews();
 const target=allowed.includes(requested)?requested:user.role==='kitchen'?'kitchen':user.role==='manager'?'overview':'register';
 if(target!==requested)history.replaceState(null,'','#'+target);
 if(view!==target)window.scrollTo(0,0);
 view=target;
 document.querySelectorAll('[data-view]').forEach(a=>{a.hidden=!allowed.includes(a.dataset.view);if(a.dataset.view===view)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
 for(const id of Object.keys(labels))set(id==='audit'?'audit-view':id,id===view);
 const managerSales=user.role==='manager'&&view==='overview', managerReport=managerSales||view==='warehouse';
 const title=managerSales?'مبيعات الفروع':labels[view][0];
 if(user.role==='manager')document.querySelector('[data-view="overview"] span:last-child').textContent='مبيعات الفروع';
 else document.querySelector('[data-view="overview"] span:last-child').textContent='نظرة عامة';
 document.querySelector('.shared-scope small').textContent=managerReport?'قراءة فقط · بيانات المعاينة الحالية':'تزامن حقيقي للطلبات. الدفع والمخزون خارج المعاينة.';
 set('kpis',!managerReport);set('manager-overview',managerSales);set('restaurant-overview',!managerSales);
 by('headline').textContent=title;by('eyebrow').textContent=view==='register'?'RESTAURANT POS':managerReport?'LEDGE • MANAGEMENT':'LEDGE • OPERATIONS';
 by('subtitle').textContent=managerSales?'تابع مبيعات وتحصيل كل فرع. الأرقام المعروضة تجريبية.':labels[view][1];
 document.title='Ledge | '+title;
 if(managerReport)management.open(by(managerSales?'manager-overview':'warehouse'),view);
 render();if(view==='audit')void audit();
}
function account(u){
 generation++;management.reset();by('manager-overview').replaceChildren();by('warehouse').replaceChildren();user=u;snapshot=null;tag='';cart.clear();pendingMemory=null;busy.clear();view='';sending=false;
 set('login-pane',!u);for(const id of ['nav','workspace','logout','staff','live'])set(id,!!u);document.body.classList.toggle('signed-in',!!u);
 if(!u)return;
 faves=read('ledge-favorites-'+u.login,[]);if(!Array.isArray(faves))faves=[];
 category='';by('search').value='';by('staff').textContent=u.label+' · '+roles[u.role];by('live').textContent='جاري الاتصال';navigate();
}
function showConnection(ok){by('live').className='pill '+(ok?'green':'red');by('live').textContent=ok?'متصل':'الاتصال متوقف';}
function renderKpis(){
 const lines=snapshot?.lines??[],tickets=snapshot?.tickets??[];
 const qty=state=>lines.filter(l=>l.state===state).reduce((n,l)=>n+l.qty,0);
 const list=[['طلبات مفتوحة',tickets.length,'◫'],['بانتظار التحضير',qty('new'),'◷'],['قيد التحضير',qty('preparing'),'◐'],['جاهز للتقديم',qty('ready'),'✓']];
 const root=by('kpis');
 if(!root.childElementCount){list.forEach(([label,,symbol])=>{const c=el('div',null,'pos-mini');c.append(el('span',symbol),el('span',label),el('strong'));root.append(c);});}
 list.forEach(([,value],i)=>{const e=root.children[i].lastChild,txt=snapshot?format(value):'—';if(e.textContent!==txt){e.textContent=txt;if(!matchMedia('(prefers-reduced-motion: reduce)').matches)e.animate?.([{opacity:.5,transform:'translateY(4px)'},{opacity:1,transform:'none'}],170);}});
}
const tableTitle=t=>{const table=snapshot?.tables.find(x=>x.id===t?.tableId);return table?ar(table.name):'تيك أواي';};
function overview(){
 const root=by('shortcuts');root.replaceChildren(...activeViews().filter(v=>['register','floor','kitchen'].includes(v)).map(v=>{const a=el('a',null,'surface');a.href='#'+v;a.append(el('b',labels[v][0]),el('small',labels[v][1],'muted'));return a;}));
 const tickets=by('open-tickets');tickets.replaceChildren(...(snapshot?.tickets||[]).map(t=>{const row=el('div',null,'line');row.append(el('b',tableTitle(t)),el('small',new Date(t.createdAt).toLocaleTimeString('ar-EG',{hour:'2-digit',minute:'2-digit'})));return row;}));
 if(!tickets.childElementCount)tickets.append(el('p',snapshot?'مفيش طلبات مفتوحة دلوقتي.':'جاري تحميل الطلبات.','empty'));
}
function catalog(){
 const products=snapshot?.products||[], q=by('search').value.trim().toLowerCase();
 const cat=Object.entries(categories).filter(([v])=>products.some(p=>p.category===v));
 by('categories').replaceChildren(...[['','الكل'],...cat].map(([v,t])=>{const b=btn(t,()=>{category=v;catalog();},'');b.setAttribute('aria-pressed',String(category===v));return b;}));
 const grid=by('catalog');grid.classList.toggle('compact-menu',density==='compact');
 const matches=products.filter(p=>(!category||p.category===category)&&(!q||(p.name+' '+ar(p.name)+' '+(categories[p.category]||'')).toLowerCase().includes(q)));
 grid.replaceChildren(...matches.map(p=>{
  const f=el('article',null,'pos-product-frame');
  const b=btn(null,()=>add(p),'product'),copy=el('span',null,'pos-product-copy');
  copy.append(el('strong',ar(p.name)),el('small',categories[p.category]||stations[p.station]||''));
  b.append(el('span',p.icon||'🍽','thumb'),copy,el('span','+','pos-add'));
  const star=btn(faves.includes(p.id)?'★':'☆',()=>{faves=faves.includes(p.id)?faves.filter(x=>x!==p.id):[...faves,p.id];write('ledge-favorites-'+user.login,faves);catalog();},'pos-star');
  star.setAttribute('aria-label','المفضلة: '+ar(p.name));star.setAttribute('aria-pressed',String(faves.includes(p.id)));f.append(b,star);return f;
 }));
 if(!matches.length)grid.append(el('p',snapshot?'مفيش أصناف مطابقة.':'جاري تحميل الأصناف.','empty'));
 const fav=products.filter(p=>faves.includes(p.id));
 set('favorites',!q&&fav.length>0);
 by('favorite-grid').replaceChildren(...fav.map(p=>btn((p.icon||'🍽')+' '+ar(p.name),()=>add(p),'btn quick-product')));
}
function updateTable(){
 const sel=form.elements.tableId, old=sel.value, tables=snapshot?.tables??[];
 if(!tables.length){sel.replaceChildren();return;}
 if(sel.options.length!==tables.length)sel.replaceChildren(...tables.map(t=>options(t.id,ar(t.name)+' · '+ar(t.area))));
 if(tables.some(t=>t.id===old))sel.value=old;
}
function formState(){
 const locked=Boolean(sending||pending());
 by('send').disabled=locked||!cart.size;
 by('logout').disabled=sending;
 set('retry',Boolean(pending()));by('retry').disabled=sending;
 form.elements.type.disabled=locked;
 const dine=form.elements.type.value==='dine_in';
 set('table-field',dine);form.elements.tableId.disabled=locked||!dine;
}
function draft(){
 const root=by('draft');root.replaceChildren();
 for(const [id,l] of cart){
  const row=el('div',null,'draft-line'),top=el('div',null,'draft-head'),actions=el('div',null,'row');
  const minus=btn('−',()=>{if(l.qty>1)l.qty--;else cart.delete(id);draft();});minus.setAttribute('aria-label','تقليل '+ar(l.p.name));
  const plus=btn('+',()=>{l.qty=Math.min(99,l.qty+1);draft();});plus.setAttribute('aria-label','زيادة '+ar(l.p.name));
  actions.append(minus,el('b',format(l.qty)),plus);
  top.append(el('strong',ar(l.p.name)),actions);
  const note=el('input');Object.assign(note,{type:'text',maxLength:120,placeholder:'ملاحظة (اختياري)',value:l.note});note.setAttribute('aria-label','ملاحظة: '+ar(l.p.name));note.oninput=()=>{l.note=note.value;};
  for(const c of [minus,plus,note])c.disabled=!!pending()||sending;
  row.append(top,note);root.append(row);
 }
 if(!root.childElementCount)root.append(el('p',pending()?'في طلب إرساله لسه غير مؤكد. أعد المحاولة بنفس الطلب.':'اختار صنف من البطاقات عشان تضيفه للطلب.','empty'));
 formState();
}
function add(p){if(pending()||sending){notify('أعد محاولة الطلب المعلّق قبل إضافة أصناف جديدة.');return;}const old=cart.get(p.id);if(old)old.qty=Math.min(99,old.qty+1);else if(cart.size<30)cart.set(p.id,{p,qty:1,note:''});draft();}
function floor(){
 const root=by('tables');root.replaceChildren();
 for(const t of snapshot?.tables||[]){
  const ticket=snapshot.tickets.find(x=>x.tableId===t.id),state=ticket?snapshot.lines.some(l=>l.ticketId===ticket.id&&l.state==='ready')?'جاهزة للتقديم':'مشغولة':'متاحة';
  const b=btn(null,()=>{if(!pending()){form.elements.type.value='dine_in';updateTable();form.elements.tableId.value=t.id;location.hash='#register';}else notify('أعد محاولة الطلب المعلّق أولًا.');},'surface floor-tile');
  b.append(el('strong',ar(t.name)),el('small',ar(t.area)+' · '+format(t.seats)+' مقاعد'),el('span',state,'pill '+(ticket?'blue':'green')));root.append(b);
 }
}
function kitchen(){
 const root=by('board'), filter=by('station').value;root.replaceChildren();
 const matches=(snapshot?.lines||[]).filter(l=>!filter||l.station===filter);
 for(const s of ['new','preparing','ready']){
  const lines=matches.filter(l=>l.state===s), column=el('section',null,'surface panelpad');
  const title=el('h2',states[s]);title.append(el('small','  '+format(lines.length)));column.append(title);
  for(const l of lines){
   const item=el('article',null,'kds-ticket'),top=el('div',null,'line');
   const t=snapshot.tickets.find(x=>x.id===l.ticketId);
   top.append(el('b',tableTitle(t)),el('small',stations[l.station]||l.station));item.append(top,el('p',format(l.qty)+' × '+ar(l.name)));
   if(l.note)item.append(el('p',l.note,'muted'));
   const next={new:'preparing',preparing:'ready',ready:'served'}[s];
   if((next==='served'&&user.role!=='kitchen')||(next!=='served'&&user.role!=='register')){
    const action=btn({preparing:'بدء التحضير',ready:'جاهز للتقديم',served:'تأكيد التقديم'}[next],async()=>{
     if(busy.has(l.id))return;busy.add(l.id);action.disabled=true;
     try{await api('/api/commands',{data:{action:next==='served'?'serve':'prepare',key:crypto.randomUUID(),lineId:l.id,next,expected:s}});busy.delete(l.id);notify('تم تحديث حالة الصنف.');await poll(true);}
     catch(e){busy.delete(l.id);notify(e.message);if(e.status===409)await poll(true);}finally{busy.delete(l.id);action.disabled=false;}
    },next==='served'?'btn lime':'btn');action.disabled=busy.has(l.id);item.append(action);
   }
   column.append(item);
  }
  if(!lines.length)column.append(el('p',snapshot?'مفيش أصناف في الحالة دي.':'جاري التحميل.','empty'));root.append(column);
 }
}
function render(){renderKpis();if(view==='overview'&&user?.role!=='manager')overview();if(view==='register'){updateTable();catalog();draft();}if(view==='floor')floor();if(view==='kitchen')kitchen();}
async function poll(force=false){
 if(polling){refresh ||= force;return polling;}
 const stamp=generation;
 polling=(async()=>{
  try{const result=await api('/api/board',{etag:force?'':tag});if(stamp!==generation)return;
   if(result.body){
    if(!user||user.login!==result.body.user.login){account(result.body.user);}
    const first=!snapshot;snapshot=result.body;tag=result.tag;
    renderKpis();if(view!=='register'||first)render();
   }
   if(user)showConnection(true);
  }catch(e){if(stamp!==generation)return;if(e.status===401){if(user){account(null);notify('انتهت الجلسة. سجّل الدخول من جديد.');}}else if(user)showConnection(false);}
 })();
 try{return await polling;}finally{polling=null;if(refresh){refresh=false;void poll(true);}}
}
async function send(data){
 if(sending||!user)return;sending=true;savePending(data);draft();
 try{await api('/api/commands',{data});savePending(null);cart.clear();notify('الطلب اتبعت للمطبخ.');await poll(true);}
 catch(e){if(e.status>=400&&e.status<500)savePending(null);notify(e.status===0||e.status>=500?'النتيجة غير مؤكدة. استخدم إعادة المحاولة بنفس الطلب عشان ما يتكررش.':e.message);}
 finally{sending=false;draft();}
}
async function audit(){if(user?.role!=='manager')return;try{const {body}=await api('/api/audit');const root=by('audit');root.replaceChildren(...body.entries.map(x=>el('div',new Date(x.at).toLocaleString('ar-EG')+' · '+x.actor+' · '+({dispatch:'إرسال',prepare:'تحضير',serve:'تقديم'}[x.action]||x.action),'line')));if(!root.childElementCount)root.append(el('p','لا توجد إجراءات مسجلة.','empty'));}catch(e){notify(e.message);}}
by('login').onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;try{const {body}=await api('/api/session',{data:Object.fromEntries(new FormData(e.target))});account(body.user);e.target.reset();notify('');void poll(true);}catch(err){notify(err.message);e.target.elements.password.value='';}finally{b.disabled=false;}};
by('logout').onclick=async()=>{try{await api('/api/sign-out',{data:{}});account(null);notify('تم تسجيل الخروج.');}catch(e){notify(e.message);}};
form.onsubmit=e=>{e.preventDefault();if(!cart.size||pending()||sending)return;const type=form.elements.type.value;void send({action:'dispatch',key:crypto.randomUUID(),type,tableId:type==='dine_in'?form.elements.tableId.value:'',items:[...cart.values()].map(l=>({productId:l.p.id,qty:l.qty,note:l.note}))});};
by('retry').onclick=()=>{if(pending())void send(pending());};form.elements.type.onchange=formState;
by('station').onchange=kitchen;by('search').oninput=catalog;by('read-audit').onclick=audit;
document.querySelectorAll('[data-density]').forEach(b=>b.onclick=()=>{density=b.dataset.density;document.querySelectorAll('[data-density]').forEach(c=>c.setAttribute('aria-pressed',String(c===b)));catalog();});
function theme(dark){document.documentElement.dataset.theme=dark?'dark':'light';by('theme').setAttribute('aria-pressed',String(dark));}
theme(read('ledge-shared-dark',false));by('theme').onclick=()=>{const dark=document.documentElement.dataset.theme!=='dark';theme(dark);write('ledge-shared-dark',dark);};
window.addEventListener('hashchange',navigate);
document.addEventListener('visibilitychange',()=>{if(user&&!document.hidden)void poll(true);});
void poll();setInterval(()=>{if(user&&!document.hidden)void poll();},3500);
