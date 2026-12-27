export const fail=m=>{throw Error(m)};
export const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export const money=n=>{const v=Number(n);if(!Number.isFinite(v)||Math.abs(v)>1e10)fail('قيمة مالية غير صالحة');return Math.round((v+Math.sign(v)*Number.EPSILON)*100)};
export const date=s=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(s||'')||Number.isNaN(Date.parse(s))||new Date(s+'T00:00:00Z').toISOString().slice(0,10)!==s)fail('التاريخ غير صحيح');return s};
export const num=(v,what='الكمية')=>{let n=Number(v);if(!Number.isFinite(n)||n<=0||n>1e8)fail(what+' غير صحيحة');return n};
export const text=(x,what)=>{let s=String(x??'').trim();if(!s)fail(what+' مطلوب');return s};
export const cents=(v)=>{if(!Number.isSafeInteger(v)||Math.abs(v)>1e12)fail('مبلغ غير صالح');return v};
export const empty=()=>({schema:1,revision:0,products:[],customers:[],invoices:[],receipts:[],cheques:[],returns:[],adjustments:[],versions:[],settings:{name:'Ledge',currency:'EGP',alertDays:7,address:'',phone:'',taxRegistration:'',commercialRegistration:'',taxDefault:0,discountDefault:0,dueDays:0},imported:false});
export const nextNumber=(db,prefix)=>prefix+'-'+String(Math.max(0,...[...db.invoices,...db.receipts,...db.cheques,...db.returns,...(db.customerPayments||[]).flatMap(p=>[p,...p.applications,...(p.reversed?[p.reversed]:[])])].map(x=>String(x.id).match(new RegExp('^'+prefix+'-(\\d+)$'))?.[1]||0).map(Number))+1).padStart(3,'0');
export const customer=(db,id)=>db.customers.find(x=>x.id===id);
export const invoice=(db,id)=>db.invoices.find(x=>x.id===id&&x.status!=='void');
export const unique=(rows,id,except)=>{if(rows.some(x=>x.id===id&&x.id!==except))fail('الرقم مستخدم بالفعل')};
export function saveSettings(db,input){
 const bounded=(v,min,max,label,integer=false)=>{const n=Number(v);if(!Number.isFinite(n)||n<min||n>max||(integer&&!Number.isInteger(n)))fail(label+' غير صالح');return n};
 const short=(x,max)=>{const s=String(x??'').trim();if(s.length>max)fail('النص أطول من المسموح');return s};
 const name=short(text(input.name,'اسم المنشأة'),100);
 const next={...db.settings,name,address:short(input.address,240),phone:short(input.phone,48),taxRegistration:short(input.taxRegistration,48),commercialRegistration:short(input.commercialRegistration,48),taxDefault:bounded(input.taxDefault,0,100,'نسبة الضريبة'),discountDefault:bounded(input.discountDefault,0,100,'الخصم'),dueDays:bounded(input.dueDays,0,3650,'مدة الاستحقاق',true),alertDays:bounded(input.alertDays,0,365,'مهلة التنبيه',true)};
 db.settings=next;return next;
}
export function datePlus(iso,days){const d=new Date(date(iso)+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10)}

