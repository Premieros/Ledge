import {STATUS,parseSnapshot,selectTasks,counts,formatTime,safeLink} from './model.mjs';
const by=id=>document.getElementById(id), create=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n};
let snapshot=null;
function render(){
 const list=by('tasks'),m=by('metrics');list.replaceChildren();m.replaceChildren();
 const all=snapshot?.tasks||[];const stats=counts(all);
 for(const [k,label] of [['total','إجمالي المهام'],...Object.entries(STATUS)]){const card=create('div',undefined,'metric');card.append(create('strong',String(stats[k])),create('span',label));m.append(card)}
 if(!snapshot){list.append(create('p','لا توجد لقطة مستوردة.'));return;}
 const tasks=selectTasks(all,{actor:by('actor').value,status:by('status').value,search:by('search').value});
 if(!tasks.length){list.append(create('p','لا توجد مهام تطابق المرشحات.'));return;}
 for(const t of tasks){
   const card=create('article',undefined,'task');const row=create('div',undefined,'row');row.append(create('h3',t.title),create('span',STATUS[t.status],'chip '+t.status));card.append(row,create('p',t.actor+' · '+t.role+' · '+formatTime(t.updatedAt),'meta'),create('p',t.summary));
   if(t.assignment){card.append(create('div','التكليف الموثّق','sectiontitle'),create('pre',t.assignment))}
   if(t.steps.length){card.append(create('div','خطوات التنفيذ الموثقة','sectiontitle'));const ol=create('ol');for(const s of t.steps){const li=create('li');li.append(create('strong',s.title),create('p',s.result),create('span',formatTime(s.at),'meta'));ol.append(li)}card.append(ol)}
   if(t.evidence.length){card.append(create('div','الأدلة','sectiontitle'));let links=create('div',undefined,'links');for(const e of t.evidence){const a=create('a',e.label);a.href=safeLink(e.url);a.target='_blank';a.rel='noopener noreferrer';links.append(a)}card.append(links)}
   list.append(card);
 }
}
function setSnapshot(s){
 snapshot=s;by('actor').replaceChildren(create('option','الكل'));by('actor').firstChild.value='';
 if(s)for(const name of [...new Set(s.tasks.map(t=>t.actor))].sort()){let o=create('option',name);o.value=name;by('actor').append(o)}
 by('search').value='';by('status').value='';by('clear').disabled=!s;
 by('stamp').textContent=s?'وقت التحقق: '+formatTime(s.checkedAt)+' (القاهرة) · المصدر: '+s.source:'';
 by('notice').textContent=s?'لقطة مستوردة محليًا. لا تتحدث تلقائيًا؛ استورد أحدث سجل من المدير عند توفره.':'لا توجد بيانات بعد. استورد سجلًا موثّقًا من جهازك.';
 render();
}
let importGeneration=0;
by('import').addEventListener('change',async ev=>{
 const generation=++importGeneration;const f=ev.target.files?.[0];ev.target.value='';if(!f)return;
 try{if(f.size>1_000_000)throw Error('حجم السجل غير مدعوم');const s=parseSnapshot(await f.text());if(generation===importGeneration)setSnapshot(s)}catch{if(generation===importGeneration)by('notice').textContent='تعذّر استيراد السجل. تحقق من الصيغة؛ لم يتم تغيير العرض السابق.';}
});
by('clear').addEventListener('click',()=>{importGeneration++;setSnapshot(null)});
for(const id of ['actor','status','search'])by(id).addEventListener(id==='search'?'input':'change',render);
render();
