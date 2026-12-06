import {translateText as ar} from './locale.mjs';
const by=x=>document.getElementById(x);
const roles={manager:'مدير',register:'كاشير',kitchen:'مطبخ'};
const states={new:'جديد',preparing:'قيد التحضير',ready:'جاهز',served:'تم التقديم'};
const stations={Kitchen:'المطبخ',Grill:'الشواية',Bar:'المشروبات'};
let user=null, snapshot=null, rev=-1, entityTag='', polling=false;
const node=(name,text,cls)=>{const el=document.createElement(name);if(text!=null)el.textContent=text;if(cls)el.className=cls;return el};
const option=(value,label)=>{const e=node('option',label);e.value=value;return e};
const printMsg=msg=>{by('notice').textContent=msg||''};
const showLive=yes=>{by('live').dataset.on=String(yes);by('live').textContent=yes?'متصل':'الاتصال متوقف؛ التحديث مؤقتًا غير متاح'};
const errors={401:'سجّل دخولك أولًا أو راجع بيانات الحساب.',403:'الصلاحية غير متاحة لهذا الحساب.',409:'تغيّرت حالة الطلب. راجع آخر تحديث ثم جرّب مرة أخرى.',429:'محاولات كثيرة؛ انتظر قليلًا قبل إعادة المحاولة.'};
async function request(path,{data,tag=false}={}){
 const headers={Accept:'application/json'};
 if(data!==undefined)headers['Content-Type']='application/json';
 if(tag&&entityTag)headers['If-None-Match']=entityTag;
 let r;try{r=await fetch(path,{method:data===undefined?'GET':'POST',body:data===undefined?undefined:JSON.stringify(data),headers,credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(7000)})}catch{throw Object.assign(Error('الاتصال غير متاح؛ جرّب مرة أخرى.'),{status:0})}
 if(r.status===304)return null;
 const body=await r.json().catch(()=>({}));
 if(!r.ok)throw Object.assign(Error(errors[r.status]||body.error||'لم يكتمل الإجراء.'),{status:r.status});
 if(tag)entityTag=r.headers.get('etag')||'';
 return body;
}
const storageKey=()=>user?'ledge-shared-pending-'+user.login:'';
function pending(){try{return JSON.parse(sessionStorage.getItem(storageKey())||'null')}catch{return null}}
function savePending(v){if(v)sessionStorage.setItem(storageKey(),JSON.stringify(v));else sessionStorage.removeItem(storageKey());by('retry').hidden=!v}
function renderUser(account){
 user=account;snapshot=null;rev=-1;entityTag='';
 by('login-pane').hidden=!!user;by('workspace').hidden=!user;by('logout').hidden=!user;
 if(!user)return;
 by('staff').textContent=user.label+' · '+roles[user.role];by('dispatch-pane').hidden=user.role==='kitchen';by('audit-pane').hidden=user.role!=='manager';
 by('draft').replaceChildren();by('board').replaceChildren();by('audit').replaceChildren();
 by('retry').hidden=!pending();
}
function fillCatalog(){
 if(!snapshot?.products.length)return;
 by('dispatch').elements.tableId.replaceChildren(...snapshot.tables.map(t=>option(t.id,ar(t.name)+' · '+ar(t.area))));
 if(!by('draft').childElementCount)addDraft();
}
function addDraft(){
 if(!snapshot?.products.length||by('draft').childElementCount>=30)return;
 const row=node('div',null,'entry'),product=node('select');product.name='productId';product.setAttribute('aria-label','الصنف');
 product.append(...snapshot.products.map(x=>option(x.id,ar(x.name))));
 const qty=node('input');Object.assign(qty,{type:'number',name:'qty',min:'1',max:'99',value:'1',required:true});qty.setAttribute('aria-label','الكمية');
 const note=node('input');Object.assign(note,{name:'note',maxLength:120,placeholder:'ملاحظة للمطبخ (اختياري)'});
 const del=node('button','حذف السطر');del.type='button';del.addEventListener('click',()=>{if(by('draft').childElementCount>1)row.remove()});
 row.append(product,qty,note,del);by('draft').append(row);
}
function renderBoard(){
 const root=by('board');root.replaceChildren();
 const bar=by('station').value,matches=snapshot.lines.filter(l=>!bar||l.station===bar);
 for(const t of snapshot.tickets){
  const lines=matches.filter(l=>l.ticketId===t.id);if(!lines.length)continue;
  const article=node('article',null,'ticket');
  const table=snapshot.tables.find(t2=>t2.id===t.tableId);
  article.append(node('h3',table?ar(table.name):'تيك أواي'),node('small',t.id.slice(0,8)));
  for(const l of lines){
   const row=node('div',null,'line'),desc=node('div');desc.append(node('strong',l.qty+' × '+ar(l.name)),node('div',states[l.state]+' · '+stations[l.station]));if(l.note)desc.append(node('small',l.note));row.append(desc);
   const action=(l.state==='new'||l.state==='preparing')&&user.role!=='register'?'prepare':l.state==='ready'&&user.role!=='kitchen'?'serve':null;
   if(action){
    const next={new:'preparing',preparing:'ready',ready:'served'}[l.state],btn=node('button',{preparing:'بدء التحضير',ready:'جاهز للتقديم',served:'تم التقديم'}[next]);btn.type='button';
    btn.addEventListener('click',async()=>{btn.disabled=true;try{await request('/api/commands',{data:{action,key:crypto.randomUUID(),lineId:l.id,expected:l.state,next}});printMsg('تم تحديث حالة الصنف.');await poll(true);}catch(err){printMsg(err.message);if(err.status===409)await poll(true);}finally{btn.disabled=false;}});
    row.append(btn);
   }
   article.append(row);
  }
  root.append(article);
 }
 if(!root.childElementCount)root.append(node('p','لا توجد طلبات في هذه المحطة.'));
}
async function poll(force=false){
 if(polling)return;polling=true;
 try{
  if(force)entityTag='';
  const next=await request('/api/board',{tag:true});showLive(true);
  if(!next)return;
  if(!user||next.user.login!==user.login)renderUser(next.user);
  if(next.rev<rev)return;
  snapshot=next;rev=next.rev;
  if(user.role!=='kitchen'&&!by('draft').childElementCount)fillCatalog();
  renderBoard();
 }catch(err){if(err.status===401){if(user){renderUser(null);printMsg('انتهت الجلسة. سجّل الدخول من جديد.')}}else showLive(false)}
 finally{polling=false;}
}
async function sendDraft(data,preserve){
 if(!preserve)savePending(data);
 by('dispatch').querySelectorAll('button').forEach(b=>b.disabled=true);
 try{
  await request('/api/commands',{data});savePending(null);by('draft').replaceChildren();addDraft();printMsg('تم إرسال الطلب مرة واحدة إلى المطبخ.');await poll(true);
 }catch(err){
  if(err.status>=400&&err.status<500)savePending(null);
  printMsg(err.status===0||err.status>=500?'النتيجة غير مؤكدة. استخدم «إعادة المحاولة» بنفس الطلب لتجنب التكرار.':err.message);
 }finally{by('dispatch').querySelectorAll('button').forEach(b=>b.disabled=false)}
}
by('login').addEventListener('submit',async ev=>{
 ev.preventDefault();const b=ev.submitter;b.disabled=true;const {username,password}=Object.fromEntries(new FormData(ev.target));
 try{const x=await request('/api/session',{data:{username,password}});ev.target.reset();renderUser(x.user);printMsg('');await poll(true);}catch(err){printMsg(err.message);ev.target.elements.password.value='';}finally{b.disabled=false;}
});
by('logout').addEventListener('click',async()=>{try{await request('/api/sign-out',{data:{}});renderUser(null);printMsg('تم تسجيل الخروج.');}catch(err){printMsg(err.message)}});
by('add').addEventListener('click',addDraft);
by('retry').addEventListener('click',()=>{const v=pending();if(v)void sendDraft(v,true);});
by('dispatch').elements.type.addEventListener('change',ev=>{by('dispatch').elements.tableId.disabled=ev.target.value==='takeaway'});
by('dispatch').addEventListener('submit',async ev=>{
 ev.preventDefault();if(pending()){printMsg('في طلب غير مؤكّد؛ أعد محاولته أولًا.');return}
 const form=ev.target,type=form.elements.type.value,tableId=type==='dine_in'?form.elements.tableId.value:'';
 const items=[...by('draft').children].map(row=>({productId:Number(row.querySelector('[name=productId]').value),qty:Number(row.querySelector('[name=qty]').value),note:row.querySelector('[name=note]').value}));
 await sendDraft({action:'dispatch',key:crypto.randomUUID(),type,tableId,items},false);
});
by('station').addEventListener('change',()=>{if(snapshot)renderBoard()});
by('read-audit').addEventListener('click',async()=>{try{const {entries}=await request('/api/audit');by('audit').replaceChildren(...entries.map(x=>node('div',(new Date(x.at)).toLocaleTimeString('ar-EG')+' · '+x.actor+' · '+({dispatch:'إرسال',prepare:'تحضير',serve:'تقديم'}[x.action]||x.action)+' · '+x.target.slice(0,8),'line')));}catch(err){printMsg(err.message)}});
void poll();setInterval(()=>{if(user&&!document.hidden)void poll();},2500);
