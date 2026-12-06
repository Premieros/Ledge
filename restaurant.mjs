import {seed,sell} from './model.mjs';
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
 if(!ticket||!Object.keys(ticket.cart).length)return t.reserved?'Reserved':'Available';
 const lines=Object.values(ticket.lines||{});
 if(lines.length&&lines.every(l=>l.state==='Served'))return 'Served';
 if(lines.some(l=>l.state==='Ready'))return 'Ready';
 if(lines.some(l=>l.state==='Preparing'))return 'Preparing';
 if(lines.length)return 'Sent';
 return 'Occupied';
}
export function holdTicket(db,ticket,key,send=false,now=Date.now()){
 if(!Object.keys(ticket.cart).length)throw Error('Add a dish before holding or sending the ticket.');
 const id=key||'H'+(db.restaurant.sequence+1);
 const lines=structuredClone(db.restaurant.drafts[id]?.lines||{}), rooms=db.restaurant.tables;
 for(const [pid,qty] of Object.entries(ticket.cart)){
  const p=db.products.find(x=>x.id===+pid);if(!Number.isInteger(qty)||qty<1||!p||qty>p.stock)throw Error('Not enough stock to hold this ticket.');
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
export function settleTicket(db,ticket,key){
 const saved=db.restaurant.drafts[key];
 if(ticket.service==='dine_in'&&(!key||!db.restaurant.tables.some(t=>t.id===key)))throw Error('Choose a table for dine-in first.');
 if(saved&&Object.values(saved.lines).some(l=>ticket.cart[l.pid]<l.qty||!ticket.cart[l.pid]))throw Error('The kitchen ticket has changed. Reopen it before settling.');
 const order=sell(db,ticket);order.service=ticket.service;order.table=saved?.table||db.restaurant.tables.find(t=>t.id===key)?.name||null;
 order.lines.forEach(l=>{l.note=(ticket.notes||{})[l.id]||''});
 if(key){delete db.restaurant.drafts[key];const table=db.restaurant.tables.find(t=>t.id===key);if(table)table.reserved=false;}
 return order;
}
