import {findParty} from './parties.mjs';
export const day=86400000;
const catalogue=[
 ['Forma lounge chair','Bouclé','Furniture',124000,52000,11,3,'🪑'],
 ['Arc table lamp','Sand','Lighting',16500,6200,24,8,'💡'],
 ['Halo vase','Stone','Ceramics',3800,1300,6,8,'🏺'],
 ['Dune serving bowl','Walnut','Ceramics',6800,2300,21,6,'🥣'],
 ['Loom throw','Oat','Textiles',12800,4800,8,9,'🧶'],
 ['Vale cushion','Moss','Textiles',4200,1700,30,8,'◈'],
 ['Oak side table','Natural','Furniture',28000,11600,5,6,'🪵'],
 ['Cove pendant','White','Lighting',22500,9000,0,3,'◉'],
 ['Ridge dining chair','Natural','Furniture',39000,17900,18,6,'🪑'],
 ['Pebble cup','Clay','Ceramics',2400,900,36,8,'☕'],
 ['Linen runner','Flax','Textiles',5500,2100,10,5,'▧'],
 ['Studio floor lamp','Brass','Lighting',32000,14000,2,4,'💡']
];
export const categories=['Furniture','Lighting','Textiles','Ceramics'];
export const suppliers=['Fieldwork Studio','Northline Supply','Atelier Grain','Westwood Trade'];
const people=['Priya Vos','Elif Kowalski','Zara Haddad','Walk-in','Amara Holm','Rafael Iversen','Maya Reyes','Dev Okafor'];
export const units=o=>o.lines.reduce((a,l)=>a+l.qty,0);
export function totals(lines,discount,tax){
 const subtotal=lines.reduce((a,l)=>a+l.price*l.qty,0),reduction=Math.round(subtotal*discount/100),net=subtotal-reduction, taxes=Math.round(net*tax/100),cost=lines.reduce((a,l)=>a+l.cost*l.qty,0);
 return {subtotal,reduction,net,tax:taxes,total:net+taxes,cost,profit:net-cost};
}
export function seed(now=Date.now()){
 const products=catalogue.map(([name,variant,category,price,cost,stock,reorder,icon],i)=>({id:i+1,sku:'LDG-'+(101+i),name,variant,category,price,cost,stock,reorder,icon,supplier:suppliers[i%4]}));
 const settings={name:'Alder & Ash',location:'Main Street',currency:'USD',tax:8.5,goal:4500,theme:'system',accent:'#c7f149',live:false,language:'en',allowNegativeStock:false};
 const orders=Array.from({length:420},(_,i)=>{
  const p=products[[3,0,2,2,1,5,4,9,11,6,10,8][i%12]];
  const channel=i%5===1?'Online':'In store',status=i%19===12?'Refunded':channel==='Online'&&i<42?'To ship':'Completed';
  const lines=[{...p,qty:i===1||i%4!==0?1:2}];const date=now-(i<17?i*21*60000:Math.ceil((i-16)/4)*day+i%4*3600000);
  return {id:6721-i,date,lines,discount:0,taxRate:8.5,customer:people[i%8],channel,status,payment:channel==='Online'?'Card':i%3?'Cash':'Card',refundAt:status==='Refunded'?date:null,shippedAt:channel==='Online'&&status==='Completed'?date+3600000:null,...totals(lines,0,8.5)};
 });
 return {settings,products,orders,counts:[],purchase:[{id:1001,supplier:suppliers[0],date:now-day,status:'Sent',items:[{id:1,qty:6,cost:52000},{id:5,qty:12,cost:4800}]},{id:1000,supplier:suppliers[2],date:now-3*day,status:'Received',receivedAt:now-day,items:[{id:3,qty:10,cost:1300}]}]};
}
export function discountLimit(settings){
 const n=settings.maxDiscount;
 return Number.isFinite(n)&&n>=0&&n<=100?n:15;
}
export function validateDiscount(settings,n){
 if(!Number.isFinite(n)||n<0||n>discountLimit(settings)||Math.abs(n*100-Math.round(n*100))>1e-7)throw Error('Discount exceeds the allowed limit or is invalid.');
 return n;
}
export function sell(db,{cart,discount=0,customer='Walk-in',customerId='',payment='Cash',channel='In store'},now=Date.now()){
 validateDiscount(db.settings,discount);
 const party=customerId?findParty(db,'customer',customerId):null;
 if(customerId&&!party)throw Error('Choose an existing customer account.');
 const lines=Object.entries(cart).map(([id,qty])=>{
  const p=db.products.find(x=>x.id===+id);
  if(!p||!Number.isInteger(qty)||qty<1||(db.settings.allowNegativeStock!==true&&qty>p.stock))throw Error('There is not enough stock for this ticket.');
  return {...p,qty};
 });
 if(!lines.length)throw Error('Add a product to the ticket first.');
 const o={id:Math.max(6721,...db.orders.map(x=>x.id))+1,date:now,currency:db.settings.currency,customer:party?.name||customer.trim()||'Walk-in',...(party?{customerId:party.id}:{}),channel,payment,discount,taxRate:db.settings.tax,status:channel==='Online'?'To ship':'Completed',lines,...totals(lines,discount,db.settings.tax)};
 lines.forEach(l=>db.products.find(x=>x.id===l.id).stock-=l.qty);db.orders.unshift(o);return o;
}
export function refund(db,id,now=Date.now()){
 const o=db.orders.find(x=>x.id===id);if(!o||o.status==='Refunded')throw Error('Order cannot be refunded twice.');
 o.status='Refunded';o.refundAt=now;o.lines.forEach(l=>{const p=db.products.find(x=>x.id===l.id);if(p)p.stock+=l.qty});return o;
}
export function receivePO(db,id,now=Date.now()){
 const po=db.purchase.find(x=>x.id===id);if(!po||po.status!=='Sent')throw Error('Only outstanding purchase orders can be received.');
 if(po.items.some(i=>!db.products.some(p=>p.id===i.id)))throw Error('A product is no longer available.');
 po.items.forEach(item=>db.products.find(p=>p.id===item.id).stock+=item.qty);
 po.status='Received';po.receivedAt=now;return po;
}
export function metrics(orders,days,now=Date.now(),offset=0){
 const from=now-(days+offset)*day,until=now-offset*day;
 const sales=orders.filter(o=>o.date>from&&o.date<=until), returns=orders.filter(o=>o.refundAt>from&&o.refundAt<=until);
 const net=(key)=>sales.reduce((n,o)=>n+o[key],0)-returns.reduce((n,o)=>n+o[key],0);
 return {sales,returns,net:net('net'),profit:net('profit'),units:sales.reduce((n,o)=>n+units(o),0)-returns.reduce((n,o)=>n+units(o),0)};
}
export function filterOrders(orders,{status='',channel='',search='',sort='date',asc=false}={}){
 const q=search.trim().toLowerCase();
 return orders.filter(o=>(!status||o.status===status)&&(!channel||o.channel===channel)&&(!q||[o.id,'#'+o.id,o.customer,...o.lines.flatMap(l=>[l.name,l.sku])].some(s=>String(s).toLowerCase().includes(q)))).sort((a,b)=>(a[sort]-b[sort])*(asc?1:-1));
}
