import {activeTables} from './floor-layout.mjs';
import {closeArrivals,transferArrivals} from './bookings.mjs';
import {seed,sell,totals,validateDiscount} from './model.mjs';
export const areas=['Main room','Terrace','Private room'];
export const menuCategories=['Starters','Mains','Desserts','Drinks'];
const menu=[
 ['Soup of the day','Starters',650,210,'🥣','Kitchen'],['Crispy calamari','Starters',980,350,'🦑','Kitchen'],['Garden salad','Starters',720,250,'🥗','Kitchen'],
 ['Grilled chicken','Mains',1550,550,'🍗','Grill'],['House burger','Mains',1420,580,'🍔','Grill'],['Mushroom pasta','Mains',1360,430,'🍝','Kitchen'],
 ['Margherita pizza','Mains',1280,410,'🍕','Kitchen'],['Chocolate cake','Desserts',690,220,'🍰','Kitchen'],['Vanilla ice cream','Desserts',480,170,'🍨','Kitchen'],
 ['Flat white','Drinks',390,110,'☕','Bar'],['Fresh lemonade','Drinks',420,135,'🍋','Bar'],['Sparkling water','Drinks',260,85,'💧','Bar'],
];
export const stations=['Kitchen','Grill','Bar'];
export const serviceNames={dine_in:'Dine in',takeaway:'Takeaway',delivery:'Delivery'};
export function restaurantSeed(now=Date.now()){
 const base=seed(now);
 base.settings={...base.settings,name:'Premier Restaurant',location:'Main Street',goal:1800};
 base.products=menu.map(([name,category,price,cost,icon,station],i)=>({id:i+1,sku:'KIT-'+(101+i),name,category,variant:'',price,cost,icon,station,stock:28+(i*7)%33,reorder:8,supplier:['Fieldwork Studio','Northline Supply','Atelier Grain','Westwood Trade'][i%4]}));
 const replacements=new Map(base.products.map(p=>[p.id,p]));
 const history=base.orders.slice(0,320).reverse();base.orders=[];
 history.forEach(o=>{
  const lines=o.lines.map(l=>({...replacements.get(l.id),qty:l.qty}));
  const subtotal=lines.reduce((a,l)=>a+l.price*l.qty,0),cost=lines.reduce((a,l)=>a+l.cost*l.qty,0),tax=Math.round(subtotal*base.settings.tax/100);
  base.orders.unshift({...o,lines,subtotal,net:subtotal,tax,total:subtotal+tax,reduction:0,cost,profit:subtotal-cost,service:o.channel==='Online'?'delivery':'dine_in'});
 });
 base.purchase=base.purchase.map(p=>({...p,items:p.items.map(i=>({...i,cost:replacements.get(i.id).cost}))}));
 base.restaurant={sequence:0,drafts:{},tables:Array.from({length:15},(_,i)=>({
  id:'T'+(i+1),name:'Table '+(i+1),area:areas[i<8?0:i<12?1:2],seats:[2,4,4,6,2,4,8,4][i%8],reserved:[4,12].includes(i),x:i<8?i%4:(i-8)%4,y:i<8?Math.floor(i/4):0
 }))};
 return base;
}
export function tableState(db,t){
 const ticket=db.restaurant.drafts[t.id];
 if(!ticket||!Object.keys(ticket.cart).length)return ticket?.seatedAt?'Occupied':t.reserved?'Reserved':'Available';
 const lines=Object.values(ticket.lines||{});
 if(lines.length&&lines.every(l=>l.state==='Served'))return 'Served';
 if(lines.some(l=>l.state==='Ready'))return 'Ready';
 if(lines.some(l=>l.state==='Preparing'))return 'Preparing';
 if(lines.length)return 'Sent';
 return 'Occupied';
}
export function holdTicket(db,ticket,key,send=false,now=Date.now()){
 if(db.restaurant.tables.some(t=>t.id===key&&t.archivedAt!=null))throw Error('Restore this table before using it.');
 if(!Object.keys(ticket.cart).length)throw Error('Add a dish before holding or sending the ticket.');
 const id=key||'H'+(db.restaurant.sequence+1);
 const lines=structuredClone(db.restaurant.drafts[id]?.lines||{}), rooms=activeTables(db);
 const hasSeatedTable=rooms.some(t=>t.id===id);
 if(ticket.service==='dine_in'&&!hasSeatedTable)throw Error('Choose a table for dine-in first.');
 for(const line of Object.values(lines)){
  const sent=Object.values(lines).filter(l=>l.pid===line.pid).reduce((n,l)=>n+l.qty,0);
  if((ticket.cart[line.pid]||0)<sent)throw Error('Sent dishes cannot be removed from the ticket here.');
 }
 for(const [pid,qty] of Object.entries(ticket.cart)){
  const p=db.products.find(x=>x.id===+pid);
  if(!Number.isInteger(qty)||qty<1||!p||(db.settings.allowNegativeStock!==true&&qty>p.stock))throw Error('Not enough stock to hold this ticket.');
 }
 for(const [pid,qty] of Object.entries(ticket.cart)){
  const p=db.products.find(x=>x.id===+pid);if(!Number.isInteger(qty)||qty<1||!p||(db.settings.allowNegativeStock!==true&&qty>p.stock))throw Error('Not enough stock to hold this ticket.');
  const previous=Object.values(lines).filter(l=>l.pid===+pid).reduce((n,l)=>n+l.qty,0);
  if(qty<previous)throw Error('Sent dishes cannot be removed from the ticket here.');
  const extra=qty-previous;
  if(send&&extra>0){const token='L'+(++db.restaurant.sequence);lines[token]={token,pid:+pid,qty:extra,state:'New',station:p.station||'Kitchen',sentAt:now,note:(ticket.notes||{})[pid]||''}}
 }
 if(!key&&db.restaurant.sequence<+id.slice(1))db.restaurant.sequence=+id.slice(1);
 const table=rooms.find(t=>t.id===id);
 if(table)table.reserved=false;
 db.restaurant.drafts[id]={...structuredClone(ticket),key:id,lines,createdAt:db.restaurant.drafts[id]?.createdAt||now,updatedAt:now,table:table?.name||null};
 return id;
}
export function advanceDish(db,key,token){
 const l=db.restaurant.drafts[key]?.lines[token];const states=['New','Preparing','Ready','Served'];const next=l&&states[states.indexOf(l.state)+1];
 if(!next)throw Error('This dish has no next kitchen step.');
 l.state=next;return next;
}
export function ticketTotal(db,ticket){
 validateDiscount(db.settings,ticket.discount??0);
 const lines=Object.entries(ticket.cart).map(([pid,qty])=>{
  const product=db.products.find(p=>p.id===+pid);
  if(!product||!Number.isInteger(qty)||qty<1||(db.settings.allowNegativeStock!==true&&qty>product.stock))throw Error('Check item availability before payment.');
  return {...product,qty};
 });
 return totals(lines,ticket.discount??0,db.settings.tax).total;
}
export function equalShares(total,count){
 if(!Number.isSafeInteger(total)||total<1||!Number.isInteger(count)||count<2||count>12||count>total)throw Error('Choose 2–12 shares that can each be paid.');
 const base=Math.floor(total/count);
 return Array.from({length:count},(_,i)=>base+(i===count-1?total-base*count:0));
}
export function moveTableTicket(db,from,to,now=Date.now()){
 const src=activeTables(db).find(t=>t.id===from), dst=activeTables(db).find(t=>t.id===to);
 const draft=db.restaurant.drafts[from];
 if(!src||!dst||from===to||!draft||draft.service!=='dine_in')throw Error('Select another table for this saved dine-in ticket.');
 if(dst.reserved||db.restaurant.drafts[to])throw Error('Destination table is reserved or already has a ticket.');
 if((draft.party||0)>dst.seats)throw Error('The destination table does not have enough seats for the party.');
 const updated={...structuredClone(draft),key:to,table:dst.name,updatedAt:now};
 db.restaurant.drafts[to]=updated;delete db.restaurant.drafts[from];transferArrivals(db,updated.arrivalIds||[updated.arrivalId],to);
 (db.restaurant.transfers??=[]).unshift({from:src.name,to:dst.name,at:now,lines:Object.values(draft.lines||{}).length});
 return updated;
}
export function mergeTableTickets(db,from,to,now=Date.now()){
 const ds=db.restaurant.drafts,source=ds[from],target=ds[to],table=activeTables(db).find(t=>t.id===to);
 if(from===to||!source||!target||!table||!activeTables(db).some(t=>t.id===from)||source.service!=='dine_in'||target.service!=='dine_in')throw Error('Choose two saved dine-in tickets to merge.');
 const accounts=[source.customerId,target.customerId].filter(Boolean);
 if(new Set(accounts).size>1||(accounts.length===1&&source.customer&&target.customer&&source.customer!==target.customer))throw Error('The tickets belong to different customer accounts.');
 if(source.discount!==target.discount)throw Error('Match the discounts on the two tickets before merging.');
 const cart={...target.cart},notes={...target.notes},lines={...target.lines};
 const guests=(source.party||0)+(target.party||0);
 if(guests>table.seats)throw Error('The destination table does not have enough seats for both parties.');
 for(const [pid,qty] of Object.entries(source.cart)){
  const product=db.products.find(p=>p.id===+pid);
  if(!product)throw Error('A dish on the source ticket is no longer available.');
  const total=(cart[pid]||0)+qty;
  if(db.settings.allowNegativeStock!==true&&total>product.stock)throw Error('There is not enough stock to merge these tickets.');
  if(notes[pid]&&source.notes?.[pid]&&notes[pid]!==source.notes[pid])throw Error('The same dish has different notes. Resolve the notes before merging.');
  cart[pid]=total;notes[pid]??=source.notes?.[pid]||'';
 }
 for(const [id,line] of Object.entries(source.lines||{})){
  if(lines[id])throw Error('A kitchen line already exists on the destination ticket.');
  lines[id]=structuredClone(line);
 }
 const arrivalIds=[...new Set([...(source.arrivalIds||[]),...(target.arrivalIds||[]),source.arrivalId,target.arrivalId].filter(Boolean))];
 const guestReferences=[...new Set([...(source.guestReferences||[]),...(target.guestReferences||[]),source.customer,target.customer].filter(Boolean))];
 const merged={...target,cart,notes,lines,party:guests,arrivalIds,guestReferences,customer:target.customer||source.customer,customerId:target.customerId||source.customerId||'',updatedAt:now};
 ds[to]=merged;delete ds[from];transferArrivals(db,arrivalIds,to);
 (db.restaurant.transfers??=[]).unshift({kind:'merge',from:source.table,to:target.table,at:now,lines:Object.keys(source.lines||{}).length});
 return structuredClone(merged);
}
export function settleTicket(db,ticket,key,parts){
 if(db.restaurant.tables.some(t=>t.id===key&&t.archivedAt!=null))throw Error('Restore this table before using it.');
 const saved=db.restaurant.drafts[key];
 if(ticket.service==='dine_in'&&(!key||!activeTables(db).some(t=>t.id===key)))throw Error('Choose a table for dine-in first.');
 const sent={};if(saved)for(const l of Object.values(saved.lines||{}))sent[l.pid]=(sent[l.pid]||0)+l.qty;
 if(Object.entries(sent).some(([id,qty])=>(ticket.cart[id]||0)<qty))throw Error('The kitchen ticket has changed. Reopen it before settling.');
 const expected=ticketTotal(db,ticket);
 const payments=parts??[{method:ticket.payment,amount:expected}];
 if(!Array.isArray(payments)||!payments.length||payments.length>12||payments.some(p=>!p||!['Cash','Card'].includes(p.method)||!Number.isSafeInteger(p.amount)||p.amount<0||(payments.length>1&&p.amount===0))||payments.reduce((n,p)=>n+p.amount,0)!==expected)throw Error('Payment lines must add up to the exact ticket total.');
 const label=new Set(payments.map(p=>p.method)).size>1?'Mixed':payments[0].method;
 const order=sell(db,{...ticket,payment:label});order.service=ticket.service;order.table=saved?.table||db.restaurant.tables.find(t=>t.id===key)?.name||null;
 order.guestReferences=saved?.guestReferences||[];closeArrivals(db,saved?.arrivalIds||(saved?.arrivalId?[saved.arrivalId]:[]),order);
 order.payments=payments.map(p=>({method:p.method,amount:p.amount}));
 order.lines.forEach(l=>{l.note=(ticket.notes||{})[l.id]||''});
 if(key){delete db.restaurant.drafts[key];const table=db.restaurant.tables.find(t=>t.id===key);if(table)table.reserved=false;}
 return order;
}
