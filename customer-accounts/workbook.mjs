import {backupName} from './excel.mjs';
import {empty,money,saveCustomer,saveProduct,addReceipt,addCheque,chequeAction,addReturn,assertState,invoice,invoiceBalance,date} from './model.mjs';
const nonempty=v=>v!==undefined&&v!==null&&String(v).trim()!=='';
const val=v=>String(v??'').trim();
const err=m=>{throw new Error(m)};
const xml=s=>{const d=new DOMParser().parseFromString(s,'application/xml');if(d.querySelector('parsererror'))err('ملف Excel تالف');return d};
const elems=(d,l)=>[...d.getElementsByTagNameNS('*',l)];
const attr=(n,k)=>n.getAttribute(k);
function unzip(buffer){
 const a=new Uint8Array(buffer),v=new DataView(buffer);if(a.length>25_000_000)err('حجم الملف أكبر من 25 ميجابايت');
 let e=a.length-22;for(;e>=Math.max(0,a.length-65557)&&v.getUint32(e,true)!==0x06054b50;e--);if(e<0||e<a.length-65557)err('ليس ملف Excel مدعومًا');
 const count=v.getUint16(e+10,true),files=new Map();let p=v.getUint32(e+16,true),total=0;let decoder=new TextDecoder();
 if(count>2000)err('الملف يحتوي أجزاء أكثر من المسموح');
 for(let i=0;i<count;i++){
  if(v.getUint32(p,true)!==0x02014b50)err('ملف Excel تالف');let flags=v.getUint16(p+8,true),method=v.getUint16(p+10,true),compressed=v.getUint32(p+20,true),size=v.getUint32(p+24,true),n=v.getUint16(p+28,true),x=v.getUint16(p+30,true),c=v.getUint16(p+32,true),offset=v.getUint32(p+42,true);
  if(flags&1||!([0,8].includes(method)))err('لا يمكن قراءة ملف Excel المشفر أو المضغوط بطريقة غير مدعومة');
  let name=decoder.decode(a.subarray(p+46,p+46+n));p+=46+n+x+c;total+=size;
  if(total>150_000_000||size>30_000_000)err('ملف Excel يتجاوز الحد بعد فك الضغط');
  if(v.getUint32(offset,true)!==0x04034b50)err('ملف Excel تالف');
  const start=offset+30+v.getUint16(offset+26,true)+v.getUint16(offset+28,true);if(start+compressed>a.length)err('ملف Excel تالف');
  files.set(name,{method,bytes:a.subarray(start,start+compressed),size});
 }
 return async name=>{
  const entry=files.get(name);if(!entry)return null;
  let bytes=entry.bytes;
  if(entry.method===8){const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();let length=0,chunks=[];while(true){const {value,done}=await reader.read();if(done)break;length+=value.length;if(length>entry.size||length>30_000_000){await reader.cancel();err('حجم غير متوقع داخل الملف')}chunks.push(value)}bytes=new Uint8Array(length);let pos=0;for(const c of chunks){bytes.set(c,pos);pos+=c.length}}
  if(bytes.length!==entry.size)err('حجم غير مطابق داخل Excel');return new TextDecoder().decode(bytes);
 }
}
function colIndex(c){let n=0;for(const x of c.match(/^[A-Z]+/)?.[0]||'')n=n*26+x.charCodeAt(0)-64;return n-1}
export async function readWorkbook(buffer){
 const get=unzip(buffer),work=await get('xl/workbook.xml'),rels=await get('xl/_rels/workbook.xml.rels');if(!work||!rels)err('ملف Excel غير مدعوم');
 const wd=xml(work),rd=xml(rels),map=new Map(elems(rd,'Relationship').map(r=>[attr(r,'Id'),attr(r,'Target')])),ss=await get('xl/sharedStrings.xml');
 const strings=ss?elems(xml(ss),'si').map(i=>elems(i,'t').map(t=>t.textContent).join('')):[];
 const sheets=Object.create(null);const isFull=elems(wd,'sheet').some(s=>attr(s,'name')===backupName);const date1904=elems(wd,'workbookPr')[0]?.getAttribute('date1904')==='1';
 for(const sheet of elems(wd,'sheet')){
  const name=attr(sheet,'name');if(!isFull&&!['data','بيانات العملاء','أرشيف الفواتير','التحصيلات','الشيكات','مرتجعات المبيعات','حركة العملاء','أعمار الديون'].includes(name))continue;
  const id=sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')||sheet.getAttribute('r:id');
  const target=map.get(id);if(!target)err('ورقة غير متاحة: '+name);
  const path=target.startsWith('/')?target.slice(1):'xl/'+target;if(!/^xl\/worksheets\/[^/]+\.xml$/.test(path))err('مسار ورقة غير مدعوم');
  const body=await get(path);if(!body)err('ورقة غير متاحة: '+name);const rows=[];
  for(const row of elems(xml(body),'row')){
    const ix=Number(attr(row,'r'))-1;if(ix<0||ix>=100000)err('عدد الصفوف غير مدعوم');let values=[];
    for(const cell of elems(row,'c')){
      const cl=colIndex(attr(cell,'r')||'');if(cl<0||cl>250)continue;
      const t=attr(cell,'t'),v=elems(cell,'v')[0]?.textContent;
      if(t==='s')values[cl]=strings[Number(v)]??'';
      else if(t==='inlineStr')values[cl]=elems(cell,'t').map(x=>x.textContent).join('');
      else if(t==='e')values[cl]=null;
      else if(t==='str'||t==='d'||t==='b')values[cl]=v??'';
      else if(v!==undefined&&v!=='')values[cl]=Number(v);
    }rows[ix]=values;
  }sheets[name]=rows;
 }
 return {sheets,date1904}
}
export function workbookState({sheets,date1904=false}){
 const db=empty(),warnings=[],errors=[];const rows=(n,from,key=0)=>(sheets[n]||[]).slice(from-1).filter(r=>r&&nonempty(r[key]));
 const d=x=>{if(typeof x==='number'){const base=date1904?Date.UTC(1904,0,1):Date.UTC(1899,11,30);return date(new Date(base+Math.floor(x)*86400000).toISOString().slice(0,10))}return date(String(x||'').slice(0,10))};
 const m=x=>money(x||0),attempt=(label,fn)=>{try{fn()}catch(e){errors.push(label+': '+e.message)}};
 if(!sheets.data||!sheets['بيانات العملاء'])err('هذا الملف ليس قالب حسابات العملاء المتوقع');
 for(const r of rows('data',3)){if(!nonempty(r[1])||!nonempty(r[2])){warnings.push('باركود بدون اسم أو سعر لم يُستورد');continue}attempt('صنف',()=>{if(db.products.some(x=>x.id===val(r[0])))err('باركود مكرر');saveProduct(db,{id:val(r[0]),name:r[1],price:m(r[2])})})}
 for(const r of rows('بيانات العملاء',4)){attempt('عميل',()=>{if(db.customers.some(x=>x.id===val(r[0])))err('كود مكرر');saveCustomer(db,{id:val(r[0]),name:r[1],phone:r[2],address:r[3],limit:m(r[4]),channel:r[5],group:r[6],group2:r[7],opening:m(r[8]),start:nonempty(r[9])?d(r[9]):'1900-01-01',active:val(r[10])!=='غير نشط',notes:r[11]})})}
 const archive=rows('أرشيف الفواتير',4);const groups=new Map();for(const r of archive){const id=val(r[0]);if(!groups.has(id))groups.set(id,[]);groups.get(id).push(r)}
 for(const [id,rr] of groups){attempt('أرشيف فاتورة',()=>{
  const h=rr.find(r=>nonempty(r[15]));if(!h||!db.customers.some(c=>c.id===val(h[3])))err('الرأس أو العميل غير موجود');
  if(!rr.every(r=>val(r[3])===val(h[3])&&d(r[1])===d(h[1])&&d(r[2])===d(h[2])))err('اختلاف بيانات بنود الفاتورة');
  const net=m(h[13]),tax=m(h[14]),total=m(h[15]);let rawCumulative=0,roundedPrior=0;const lines=rr.map((r,i)=>{const qty=Number(r[8]),price=m(r[9]),discount=m(r[10]),gross=Math.round(qty*price),n=m(r[11]);if(!Number.isFinite(qty)||qty<=0||price<0||discount<0||Math.abs(gross-discount-n)>1)err('قيمة بند الأرشيف غير متطابقة');rawCumulative+=Number(r[11]);const rounded=m(rawCumulative),allocated=rounded-roundedPrior;roundedPrior=rounded;return {id:val(r[6])||String(i+1),productId:val(r[17]),name:val(r[7]),qty,price,gross,discount:gross-allocated,discountRate:gross?discount/gross*100:0,net:allocated,sourceNet:String(r[11]),sourceDiscount:String(r[10])}});
  if(new Set(lines.map(l=>l.id)).size!==lines.length||lines.reduce((n,l)=>n+l.net,0)!==net||net+tax!==total)err('إجمالي الأرشيف لا يطابق البنود');
  let accumulated=0,prior=0;for(const l of lines){accumulated+=l.net;const next=net?Math.round(tax*accumulated/net):0;l.tax=next-prior;l.total=l.net+l.tax;prior=next}
  db.invoices.push({id,customerId:val(h[3]),customerName:val(h[4]),date:d(h[1]),due:d(h[2]),notes:val(h[16]),status:'posted',taxRate:Number(h[12]||0)*100,total,net,tax,subtotal:lines.reduce((n,l)=>n+l.gross,0),discount:lines.reduce((n,l)=>n+l.discount,0),lines,imported:true});
 })}
 for(const r of rows('التحصيلات',4)){attempt('تحصيل',()=>{if(val(r[8])!=='مرحّل'||m(r[6])!==m(r[9]))err('إيصال غير مرحّل أو غير متطابق');if(invoice(db,val(r[2]))?.customerId!==val(r[3]))err('العميل لا يطابق الفاتورة');addReceipt(db,{id:val(r[0]),date:d(r[1]),invoiceId:val(r[2]),method:val(r[5]),amount:m(r[6]),notes:r[7]})})}
 for(const r of rows('الشيكات',4)){attempt('ورقة قبض',()=>{if(invoice(db,val(r[2]))?.customerId!==val(r[3]))err('العميل لا يطابق الفاتورة');const cheque=addCheque(db,{id:val(r[0]),date:d(r[1]),invoiceId:val(r[2]),number:val(r[5]),bank:r[6],amount:m(r[7]),due:d(r[8]),notes:r[11]});const status=val(r[9]);if(status==='محصل'||status==='محصّل'){if(m(r[13])!==cheque.amount)err('قيمة التحصيل لا تطابق الشيك');chequeAction(db,cheque.id,'cleared',d(r[10]));}else if(status==='مرتد'){chequeAction(db,cheque.id,'returned',d(r[10]));warnings.push('شيك مرتد: الأرشيف لا يبيّن التحصيل السابق، بقيت قيمته للمتابعة ولم تخصم المديونية')}else if(['ملغى','ملغي'].includes(status)){chequeAction(db,cheque.id,'cancelled',d(r[10]))}else if(status!=='مستلم')err('حالة شيك غير معروفة')})}
 const returned=new Map();for(const r of rows('مرتجعات المبيعات',4)){if(m(r[20])<=0){warnings.push('بند مرتجع غير مرحّل لم يُستورد');continue}const id=val(r[0]);if(!returned.has(id))returned.set(id,[]);returned.get(id).push(r)}
 for(const [id,rr] of returned){attempt('مرتجع',()=>{const h=rr[0];if(!rr.every(r=>val(r[2])===val(h[2])&&d(r[1])===d(h[1])))err('اختلاف بيانات المرتجع');const ret=addReturn(db,{id,date:d(h[1]),invoiceId:val(h[2]),notes:val(h[6]),lines:rr.map(r=>({lineId:val(r[3]),qty:Number(r[19])}))});if(ret.amount!==rr.reduce((n,r)=>n+m(r[20]),0))err('قيمة المرتجع لا تتطابق بالحساب')})}
 // Do not import computed combined movements or aging again. Only compare
 // their source keys and expose unmatched/legacy adjustments for review.
 for(const r of rows('حركة العملاء',4,1)){if(!invoice(db,val(r[1]))&&!db.receipts.some(x=>x.id===val(r[1]))&&!db.returns.some(x=>x.id===val(r[1]))&&!db.cheques.some(x=>x.id===val(r[1])))errors.push('حركة تاريخية غير مطابقة في الأرشيف؛ راجعها قبل اعتماد الاستيراد')}
 for(const r of rows('أعمار الديون',4,2)){if(m(r[6])!==0)errors.push('تحصيل تاريخي يدوي في أعمار الديون يحتاج تسوية منفصلة');const bal=invoiceBalance(db,val(r[2]));if(bal!==null&&nonempty(r[7])&&Math.abs(bal-m(r[7]))>1)errors.push('الرصيد المحسوب لا يطابق أعمار الديون')}
 if((sheets['أرشيف الفواتير']||[]).slice(3).some(r=>r&&nonempty(r[19])))errors.push('يتضمن الأرشيف نسخ تعديل سابقة: يلزم استيراد تاريخي منفصل دون تغيير المستندات');
 db.imported=true;try{assertState(db)}catch(e){errors.push(e.message)}
 return {db,warnings:[...new Set(warnings)].map(w=>({message:w,count:warnings.filter(x=>x===w).length})),errors:[...new Set(errors)],counts:{products:db.products.length,customers:db.customers.length,invoices:db.invoices.length,receipts:db.receipts.length,cheques:db.cheques.length,returns:db.returns.length}};
}

// A new workbook is a reconciliation input, never a destructive replacement.
// Stable document keys preserve local operations and previous posted history.
const canonical=(x)=>JSON.stringify(x);
const invoiceKey=i=>({id:i.id,customerId:i.customerId,customerName:i.customerName,date:i.date,due:i.due,status:i.status,notes:i.notes||'',tax:i.tax,total:i.total,net:i.net,lines:i.lines.map(l=>({id:l.id,productId:l.productId,name:l.name,qty:l.qty,price:l.price,discount:l.discount,net:l.net,total:l.total}))});
const receiptKey=r=>({id:r.id,invoiceId:r.invoiceId,customerId:r.customerId,date:r.date,amount:r.amount,method:r.method,notes:r.notes||''});
const chequeKey=c=>({id:c.id,invoiceId:c.invoiceId,customerId:c.customerId,number:c.number,bank:c.bank,amount:c.amount,date:c.date,due:c.due,notes:c.notes||''});
const returnKey=r=>({id:r.id,invoiceId:r.invoiceId,customerId:r.customerId,date:r.date,amount:r.amount,notes:r.notes||'',lines:r.lines.map(l=>({lineId:l.lineId,qty:l.qty,amount:l.amount}))});
const same=(a,b)=>canonical(a)===canonical(b);
export function mergeWorkbook(current,incoming) {
 const db=structuredClone(current),errors=[],changes={newProducts:0,updatedProducts:0,newCustomers:0,updatedCustomers:0,newInvoices:0,newReceipts:0,newCheques:0,updatedCheques:0,newReturns:0,unchanged:0};
 const conflict=(kind,id,msg)=>errors.push({kind,id,message:msg});
 const attempt=(kind,id,fn)=>{try{fn()}catch(e){conflict(kind,id,e.message)}};
 for(const p of incoming.products)attempt('صنف',p.id,()=>{
  const old=db.products.find(x=>x.id===p.id);
  if(!old){saveProduct(db,p);changes.newProducts++}
  else if(old.name!==p.name||old.price!==p.price){saveProduct(db,{...p,active:old.active});changes.updatedProducts++}
  else changes.unchanged++;
 });
 for(const c of incoming.customers)attempt('عميل',c.id,()=>{
  const old=db.customers.find(x=>x.id===c.id);
  if(!old){saveCustomer(db,c);changes.newCustomers++}
  else if(!same(old,c)){saveCustomer(db,c);changes.updatedCustomers++}
  else changes.unchanged++;
 });
 function addDocuments(key,fn,countLabel,kind){
  for(const incomingRow of incoming[key])attempt(kind,incomingRow.id,()=>{
   const old=db[key].find(r=>r.id===incomingRow.id);
   if(old){if(!same(fn(old),fn(incomingRow)))err('المستند موجود بقيم مختلفة؛ لم يُعدّل السجل التاريخي');changes.unchanged++;return}
   if(key!=='invoices'){
    const parent=invoice(db,incomingRow.invoiceId);
    if(!parent||parent.customerId!==incomingRow.customerId||errors.some(e=>e.kind==='فاتورة'&&e.id===parent.id))err('الفاتورة المرتبطة غير متطابقة');
   }else if(!db.customers.some(c=>c.id===incomingRow.customerId))err('العميل غير موجود');
   db[key].push(structuredClone(incomingRow));changes[countLabel]++;
  });
 }
 addDocuments('invoices',invoiceKey,'newInvoices','فاتورة');
 addDocuments('receipts',receiptKey,'newReceipts','تحصيل');
 for(const c of incoming.cheques)attempt('شيك',c.id,()=>{
  const old=db.cheques.find(x=>x.id===c.id),i=invoice(db,c.invoiceId);
  if(!i||i.customerId!==c.customerId||errors.some(e=>e.kind==='فاتورة'&&e.id===i.id))err('الفاتورة المرتبطة غير متطابقة');
  if(!old){if(db.cheques.some(x=>x.number===c.number&&x.bank===c.bank))err('رقم الشيك مستخدم');db.cheques.push(structuredClone(c));changes.newCheques++;return}
  if(!same(chequeKey(old),chequeKey(c)))err('بيانات الشيك الأساسية مختلفة؛ لم يُعدّل المستند');
  const last=c.events.at(-1),prior=old.events.at(-1);
  if(same(old.events,c.events)||(!last&&prior)){changes.unchanged++;return}
  // A newly supplied status can extend the existing history, but an older
  // workbook never rewinds a receipt. A returned sheet may omit past clearance.
  if(last&&old.events.some(e=>e.status===last.status&&e.date===last.date)){changes.unchanged++;return}
  if(last&&(!prior||prior.date<=last.date)){chequeAction(db,old.id,last.status,last.date);changes.updatedCheques++;return}
  err('تاريخ أو حالة الشيك يتعارض مع السجل الحالي');
 });
 addDocuments('returns',returnKey,'newReturns','مرتجع');
 try{assertState(db)}catch(e){conflict('مطابقة','',e.message)}
 db.imported=true;
 return {db:errors.length?null:db,errors,changes};
}
