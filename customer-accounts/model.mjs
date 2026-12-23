const fail=m=>{throw Error(m)};
export const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export const money=n=>{const v=Number(n);if(!Number.isFinite(v)||Math.abs(v)>1e10)fail('قيمة مالية غير صالحة');return Math.round((v+Math.sign(v)*Number.EPSILON)*100)};
export const date=s=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(s||'')||Number.isNaN(Date.parse(s))||new Date(s+'T00:00:00Z').toISOString().slice(0,10)!==s)fail('التاريخ غير صحيح');return s};
const num=(v,what='الكمية')=>{let n=Number(v);if(!Number.isFinite(n)||n<=0||n>1e8)fail(what+' غير صحيحة');return n};
const text=(x,what)=>{let s=String(x??'').trim();if(!s)fail(what+' مطلوب');return s};
const cents=(v)=>{if(!Number.isSafeInteger(v)||Math.abs(v)>1e12)fail('مبلغ غير صالح');return v};
export const empty=()=>({schema:1,revision:0,products:[],customers:[],invoices:[],receipts:[],cheques:[],returns:[],adjustments:[],versions:[],settings:{name:'Ledge',currency:'EGP',alertDays:7,address:'',phone:'',taxRegistration:'',commercialRegistration:'',taxDefault:0,discountDefault:0,dueDays:0},imported:false});
export const nextNumber=(db,prefix)=>prefix+'-'+String(Math.max(0,...[...db.invoices,...db.receipts,...db.cheques,...db.returns].map(x=>String(x.id).match(new RegExp('^'+prefix+'-(\\d+)$'))?.[1]||0).map(Number))+1).padStart(3,'0');
export const customer=(db,id)=>db.customers.find(x=>x.id===id);
export const invoice=(db,id)=>db.invoices.find(x=>x.id===id&&x.status!=='void');
const unique=(rows,id,except)=>{if(rows.some(x=>x.id===id&&x.id!==except))fail('الرقم مستخدم بالفعل')};
export function saveCustomer(db,input){
 const id=text(input.id,'كود العميل');const old=customer(db,id);
 const row={id,name:text(input.name,'اسم العميل'),phone:String(input.phone||''),address:String(input.address||''),limit:cents(input.limit||0),opening:cents(input.opening||0),start:date(input.start||today()),channel:String(input.channel||''),group:String(input.group||''),group2:String(input.group2||''),active:input.active!==false,notes:String(input.notes||'')};
 if(old&&(old.opening!==row.opening||old.start!==row.start)&&[...db.invoices,...db.receipts,...db.cheques,...db.adjustments].some(x=>x.customerId===id))fail('لا يمكن تعديل الرصيد الافتتاحي أو تاريخه بعد وجود حركات');
 if(old)Object.assign(old,row);else db.customers.push(row);return row;
}
export function saveProduct(db,input){
 const id=text(input.id,'باركود');let old=db.products.find(x=>x.id===id);
 const row={id,name:text(input.name,'اسم الصنف'),price:cents(input.price),active:input.active!==false};if(row.price<0)fail('السعر غير صالح');
 if(old)Object.assign(old,row);else db.products.push(row);return row;
}
export const invoiceTotals=(lines,taxRate=0)=>{
 taxRate=Number(taxRate);if(!Number.isFinite(taxRate)||taxRate<0||taxRate>100)fail('نسبة الضريبة غير صحيحة');
 let subtotal=0,discount=0,net=0;const result=lines.map(l=>{
  const qty=num(l.qty),price=cents(l.price);if(price<0)fail('السعر غير صحيح');const gross=Math.round(qty*price);const d=Number(l.discountRate||0);if(!Number.isFinite(d)||d<0||d>100)fail('نسبة الخصم غير صحيحة');
  const reduction=Math.round(gross*d/100),lineNet=gross-reduction;subtotal+=gross;discount+=reduction;net+=lineNet;return {...l,qty,price,discountRate:d,gross,discount:reduction,net:lineNet};
 });const tax=Math.round(net*taxRate/100);let allocated=0;
 result.forEach((l,i)=>{const target=net?Math.round(tax*result.slice(0,i+1).reduce((a,b)=>a+b.net,0)/net):0;l.tax=target-allocated;allocated=target;l.total=l.net+l.tax;});
 return {lines:result,subtotal,discount,net,taxRate,tax,total:cents(net+tax)};
};
export const linked=(db,id)=>[...db.receipts,...db.cheques,...db.returns].some(x=>x.invoiceId===id);
export function saveInvoice(db,input,{edit=false}={}){
 let id=text(input.id,'رقم الفاتورة');let old=db.invoices.find(x=>x.id===id);
 if((edit&&!old)||(!edit&&old)||old?.status==='void')fail('رقم الفاتورة غير متاح');
 if(edit&&linked(db,id))fail('الفاتورة مرتبطة بتحصيل أو شيك أو مرتجع، لا يمكن تعديلها');
 let c=customer(db,input.customerId);if(!c||!c.active)fail('اختر عميل نشط');
 const issued=date(input.date),due=date(input.due);if(due<issued)fail('الاستحقاق لا يسبق تاريخ الفاتورة');
 if(!input.lines?.length)fail('أضف بنداً واحداً على الأقل');
 const rows=input.lines.map((l,i)=>{let p=db.products.find(x=>x.id===l.productId);if(!p||!p.active)fail('الصنف غير متاح');return {...l,id:String(i+1),name:p.name,productId:p.id}});
 const t=invoiceTotals(rows,input.taxRate);if(t.total<=0)fail('إجمالي الفاتورة يجب أن يكون أكبر من صفر');
 const row={id,customerId:c.id,customerName:c.name,date:issued,due,notes:String(input.notes||''),status:'posted',...t};
 if(old){db.versions.push({action:'تعديل',at:new Date().toISOString(),document:structuredClone(old)});Object.assign(old,row);}else db.invoices.push(row);
 return row;
}
export function voidInvoice(db,id){
 const row=invoice(db,id);if(!row)fail('الفاتورة غير موجودة');if(linked(db,id))fail('لا يمكن إلغاء فاتورة مرتبطة بحركة');
 db.versions.push({action:'إلغاء',at:new Date().toISOString(),document:structuredClone(row)});row.status='void';return row;
}
export function addReceipt(db,input){
 let inv=invoice(db,input.invoiceId);if(!inv)fail('اختر فاتورة صالحة');let id=text(input.id,'رقم الإيصال');unique(db.receipts,id);
 const amount=cents(input.amount);if(amount<=0)fail('المبلغ يجب أن يكون أكبر من صفر');const day=date(input.date);if(day<inv.date)fail('تاريخ القبض يسبق الفاتورة');
 const row={id,invoiceId:inv.id,customerId:inv.customerId,date:day,amount,method:text(input.method,'طريقة السداد'),notes:String(input.notes||'')};db.receipts.push(row);return row;
}
export function addCheque(db,input){
 const inv=invoice(db,input.invoiceId);if(!inv)fail('اختر فاتورة صالحة');const id=text(input.id,'رقم الإيصال');unique(db.cheques,id);const number=text(input.number,'رقم الشيك'),bank=text(input.bank,'البنك');
 if(db.cheques.some(x=>x.number===number&&x.bank===bank))fail('رقم الشيك موجود لنفس البنك');
 let amount=cents(input.amount);if(amount<=0)fail('المبلغ يجب أن يكون أكبر من صفر');const issued=date(input.date),due=date(input.due);if(issued<inv.date||due<issued)fail('راجع تاريخ الاستلام والاستحقاق');
 const row={id,invoiceId:inv.id,customerId:inv.customerId,number,bank,amount,date:issued,due,notes:String(input.notes||''),events:[]};db.cheques.push(row);return row;
}
export const chequeStatus=(x,asOf='9999-12-31')=>x.events.filter(e=>e.date<=asOf).at(-1)?.status||'received';
export function chequeAction(db,id,status,at){
 const c=db.cheques.find(x=>x.id===id);if(!c)fail('الشيك غير موجود');at=date(at);const prev=chequeStatus(c);
 if(at<(c.events.at(-1)?.date||c.date)||!({received:['cleared','returned','cancelled'],cleared:['returned']}[prev]||[]).includes(status))fail('هذه الحركة غير متاحة لإجراء الشيك الحالي');
 c.events.push({status,date:at});return c;
}
export function returnedQty(db,id,lineId){return db.returns.filter(r=>r.invoiceId===id).flatMap(r=>r.lines).filter(l=>l.lineId===lineId).reduce((n,l)=>n+l.qty,0)}
export function addReturn(db,input){
 const inv=invoice(db,input.invoiceId);if(!inv)fail('الفاتورة الأصلية غير موجودة');const id=text(input.id,'رقم المرتجع');unique(db.returns,id);let at=date(input.date);if(at<inv.date)fail('تاريخ المرتجع يسبق الفاتورة');if(!input.lines?.length)fail('أدخل كمية مرتجعة');
 let seen=new Set();const lines=input.lines.map(r=>{let l=inv.lines.find(x=>x.id===r.lineId);if(!l||seen.has(r.lineId))fail('بند مكرر أو غير موجود');seen.add(r.lineId);let qty=num(r.qty),prior=returnedQty(db,inv.id,l.id);if(qty+prior>l.qty+1e-8)fail('الكمية تتجاوز المتاح للمرتجع');
 const after=Math.round(l.total*(qty+prior)/l.qty),before=Math.round(l.total*prior/l.qty);return {lineId:l.id,name:l.name,productId:l.productId,qty,amount:after-before};});
 const row={id,invoiceId:inv.id,customerId:inv.customerId,date:at,notes:String(input.notes||''),lines,amount:cents(lines.reduce((n,l)=>n+l.amount,0))};db.returns.push(row);return row;
}
export function movements(db,id,asOf='9999-12-31'){
 const rows=[];const add=(r,type,debit,credit,face=0,reference='')=>{if(r.date<=asOf&&(!id||id===r.customerId))rows.push({id:r.id,date:r.date,customerId:r.customerId,type,debit,credit,face,reference,notes:r.notes||''})};
 for(const c of db.customers){if(c.opening)add({id:'OPEN-'+c.id,date:c.start,customerId:c.id},'رصيد افتتاحي',Math.max(0,c.opening),Math.max(0,-c.opening))}
 for(const i of db.invoices){if(i.status==='posted')add(i,'فاتورة مبيعات',i.total,0,0,i.id)}
 for(const p of db.receipts)add(p,'تحصيل',0,p.amount,0,p.invoiceId);
 for(const r of db.returns)add(r,'مرتجع مبيعات',0,r.amount,0,r.invoiceId);
 for(const a of db.adjustments)add(a,'تسوية موثقة',a.debit,a.credit,0,a.reference||'');
 for(const c of db.cheques){
  add(c,'استلام ورقة قبض',0,0,c.amount,c.invoiceId);let prior='received';
  for(const e of c.events){const label={cleared:'تحصيل ورقة قبض',returned:'ارتداد ورقة قبض',cancelled:'إلغاء ورقة قبض'}[e.status];add({...c,date:e.date},label,e.status==='returned'&&prior==='cleared'?c.amount:0,e.status==='cleared'?c.amount:0,c.amount,c.invoiceId);prior=e.status}
 }
 return rows.sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
}
export function invoiceBalance(db,id,asOf='9999-12-31'){
 const i=invoice(db,id);if(!i||i.date>asOf)return null;
 const linkedRows=movements(db,i.customerId,asOf).filter(r=>r.reference===id&&r.type!=='فاتورة مبيعات');return i.total+linkedRows.reduce((n,r)=>n+r.debit-r.credit,0)
}
export function customerBalance(db,id,asOf='9999-12-31'){return movements(db,id,asOf).reduce((n,r)=>n+r.debit-r.credit,0)}
export const daysBetween=(from,to)=>Math.round((Date.parse(to)-Date.parse(from))/86400000);
export function aging(db,asOf=today()){return db.invoices.filter(i=>i.status==='posted'&&i.date<=asOf).map(i=>({...i,open:invoiceBalance(db,i.id,asOf),late:daysBetween(i.due,asOf)}))}
export function alerts(db,asOf=today(),window=db.settings.alertDays){return [
 ...aging(db,asOf).filter(i=>i.open>0).map(i=>({id:i.id,type:'فاتورة',customerId:i.customerId,due:i.due,amount:i.open,days:daysBetween(asOf,i.due),state:'open'})),
 ...db.cheques.filter(c=>c.date<=asOf&&['received','returned'].includes(chequeStatus(c,asOf))).map(c=>({id:c.id,type:'شيك',customerId:c.customerId,due:c.due,amount:c.amount,days:daysBetween(asOf,c.due),state:chequeStatus(c,asOf)}))
 ].filter(x=>x.days<=window||x.state==='returned').sort((a,b)=>a.due.localeCompare(b.due))}
export function summary(db,from='0001-01-01',to=today()){
 const rows=movements(db,null,to).filter(r=>r.date>=from);const sum=(type,key)=>rows.filter(r=>r.type===type).reduce((n,r)=>n+r[key],0);
 const balances=db.customers.map(c=>({...c,balance:customerBalance(db,c.id,to)}));const ar=aging(db,to);return {sales:sum('فاتورة مبيعات','debit'),returns:sum('مرتجع مبيعات','credit'),collections:sum('تحصيل','credit')+sum('تحصيل ورقة قبض','credit')-sum('ارتداد ورقة قبض','debit'),debt:balances.reduce((n,c)=>n+Math.max(0,c.balance),0),credit:balances.reduce((n,c)=>n+Math.max(0,-c.balance),0),open:ar.filter(i=>i.open>0).length,overdue:ar.filter(i=>i.open>0&&i.late>0).reduce((n,i)=>n+i.open,0),pending:db.cheques.filter(c=>c.date<=to&&chequeStatus(c,to)==='received').reduce((n,c)=>n+c.amount,0),balances}
}
export function assertState(db){
 if(db?.schema!==1)fail('صيغة النسخة غير مدعومة');
 for(const k of ['products','customers','invoices','receipts','cheques','returns','adjustments','versions'])if(!Array.isArray(db[k]))fail('ملف غير صالح');
 for(const k of ['products','customers','invoices','receipts','cheques','returns','adjustments'])if(new Set(db[k].map(x=>x.id)).size!==db[k].length)fail('معرّفات مكررة في '+k);
 for(const p of db.products){text(p.id,'باركود');text(p.name,'اسم الصنف');cents(p.price);}
 for(const c of db.customers){text(c.id,'كود العميل');text(c.name,'اسم العميل');date(c.start);cents(c.opening);cents(c.limit)}
 for(const i of db.invoices){if(!customer(db,i.customerId)||!['posted','void'].includes(i.status)||!i.lines?.length)fail('فاتورة غير صالحة');date(i.date);date(i.due);if(i.due<i.date)fail('استحقاق غير صالح');cents(i.total);if(i.lines.reduce((n,l)=>n+cents(l.total),0)!==i.total)fail('إجمالي الفاتورة غير مطابق');}
 for(const k of ['receipts','cheques','returns'])for(const r of db[k]){const i=invoice(db,r.invoiceId);if(!i||i.customerId!==r.customerId)fail('حركة لا تطابق فاتورتها');date(r.date);if(r.date<i.date||cents(r.amount)<=0)fail('حركة غير صالحة');if(k==='cheques'){date(r.due);let prior='received',prevDate=r.date;for(const e of r.events){if(date(e.date)<prevDate||!({received:['cleared','returned','cancelled'],cleared:['returned']}[prior]||[]).includes(e.status))fail('تاريخ حالة شيك غير صالح');prevDate=e.date;prior=e.status}}}
 for(const i of db.invoices)for(const l of i.lines)if(returnedQty(db,i.id,l.id)>l.qty+1e-8)fail('مرتجع زائد');
 return db;
}

export function saveSettings(db,input){
 const bounded=(v,min,max,label,integer=false)=>{const n=Number(v);if(!Number.isFinite(n)||n<min||n>max||(integer&&!Number.isInteger(n)))fail(label+' غير صالح');return n};
 const short=(x,max)=>{const s=String(x??'').trim();if(s.length>max)fail('النص أطول من المسموح');return s};
 const name=short(text(input.name,'اسم المنشأة'),100);
 const next={...db.settings,name,address:short(input.address,240),phone:short(input.phone,48),taxRegistration:short(input.taxRegistration,48),commercialRegistration:short(input.commercialRegistration,48),taxDefault:bounded(input.taxDefault,0,100,'نسبة الضريبة'),discountDefault:bounded(input.discountDefault,0,100,'الخصم'),dueDays:bounded(input.dueDays,0,3650,'مدة الاستحقاق',true),alertDays:bounded(input.alertDays,0,365,'مهلة التنبيه',true)};
 db.settings=next;return next;
}
export function datePlus(iso,days){const d=new Date(date(iso)+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10)}

/** Parse Excel-style pasted rows atomically; no product or draft is mutated until every row validates. */
export function bulkInvoiceLines(products,current,codeText,quantityText='',discountRate=0){
 const normalize=s=>String(s??'').replace(/\r\n?/g,'\n');
 const lines=s=>{const rows=normalize(s).split('\n');while(rows.length&&!rows.at(-1).trim())rows.pop();return rows};
 const codes=lines(codeText),separate=lines(quantityText);
 if(!codes.length)fail('الصق أكواد الأصناف أولًا');
 if(codes.length>1000||normalize(codeText).length>100000||normalize(quantityText).length>30000)fail('الحد الأقصى 1,000 سطر لكل دفعة');
 if(separate.length&&separate.length!==codes.length)fail('عدد الكميات ('+separate.length+') لا يطابق عدد الأكواد ('+codes.length+')');
 const byCode=new Map(products.filter(p=>p.active).map(p=>[p.id,p])),grouped=new Map(),errors=[];
 for(let i=0;i<codes.length;i++){
  const raw=codes[i];
  const row=raw.includes('\t')?raw.split('\t').map(s=>s.trim()):raw.trim().split(/ +/);
  const code=row[0],provided=separate.length?separate[i].trim():row[1]??'1';
  if(!code||row.length>2||(separate.length&&row.length>1)){errors.push('سطر '+(i+1)+': استخدم كودًا واحدًا وكمية واحدة فقط');continue}
  const prod=byCode.get(code);
  if(!prod){errors.push('سطر '+(i+1)+': الكود '+code+' غير موجود أو غير نشط');continue}
  const normalized=provided.replace(/,/g,'');
  if(!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,4})?$/.test(provided)||!Number.isFinite(Number(normalized))||Number(normalized)<=0||Number(normalized)>1e8){
   errors.push('سطر '+(i+1)+': كمية غير صالحة للكود '+code);continue;
  }
  const units=Math.round(Number(normalized)*10000);
  const existing=grouped.get(code)||{prod,units:0};existing.units+=units;grouped.set(code,existing);
 }
 if(errors.length)fail(errors.slice(0,10).join('\n')+(errors.length>10?'\nو'+(errors.length-10)+' أخطاء أخرى':''));
 const result=structuredClone(current);
 for(const [code,{prod,units}] of grouped){
  const matches=result.filter(l=>l.productId===code);
  if(matches.length>1)fail('الكود '+code+' موجود في أكثر من بند؛ راجع البنود قبل الإضافة');
  const l=matches[0],prior=Number(l?.qty||0)*10000;
  if(!Number.isFinite(prior)||Math.abs(prior-Math.round(prior))>0.00001)fail('كمية البند الحالي للكود '+code+' تحتاج مراجعة');
  const quantity=(Math.round(prior)+units)/10000;
  if(!Number.isFinite(quantity)||quantity<=0||quantity>1e8)fail('إجمالي كمية الكود '+code+' أكبر من المسموح');
  if(l)l.qty=quantity;
  else result.push({productId:code,name:prod.name,price:prod.price,qty:quantity,discountRate});
 }
 return {lines:result,count:grouped.size,rows:codes.length};
}
