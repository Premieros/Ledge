import {businessDay} from './daily.mjs';

const units={g:1000,ml:1000,unit:1};
const seed=[
 ['veg','Vegetables','g',18000,320],['fish','Calamari','g',9000,860],['chicken','Chicken','g',14000,510],
 ['beef','Beef','g',12000,720],['flour','Flour and dough','g',20000,180],['dairy','Milk and dairy','ml',14000,230],
 ['cocoa','Chocolate','g',7000,690],['coffee','Coffee beans','g',6000,2100],['lemon','Lemons','g',8000,390],
 ['water','Bottled water','unit',80,90],
];
const initial={1:{veg:240,dairy:40},2:{fish:170,flour:35},3:{veg:260},4:{chicken:210,veg:110},5:{beef:160,flour:90},6:{flour:150,veg:120,dairy:60},7:{flour:190,veg:110,dairy:85},8:{flour:70,cocoa:45,dairy:20},9:{dairy:140},10:{coffee:18,dairy:160},11:{lemon:115},12:{water:1}};
const requiredInt=(n,min,max=1e8)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
export function initializeMaterials(db){
 if(db.materialLedger)return db.materialLedger;
 const currency=db.settings.currency;
 const items=seed.map(([id,name,unit,quantity,price])=>({id,name,unit,quantity,basis:units[unit],price,currency}));
 const recipes={};
 for(const product of db.products||[]){
  if(product.sku==='KIT-'+(100+product.id)&&initial[product.id])recipes[product.id]={...initial[product.id]};
 }
 return db.materialLedger={items,recipes,movements:[],sequence:0};
}
export function addMaterial(db,{name,unit,quantity,price},at=Date.now()){
 const ledger=initializeMaterials(db),clean=String(name||'').trim();
 if(!clean||clean.length>70||!Object.hasOwn(units,unit)||!requiredInt(quantity,0)||!requiredInt(price,0,1e7))throw Error('Enter a material name, unit, opening quantity and price.');
 if(ledger.items.some(m=>m.name.toLowerCase()===clean.toLowerCase()))throw Error('A material with this name already exists.');
 const item={id:'m'+(++ledger.sequence),name:clean,unit,quantity,basis:units[unit],price,currency:db.settings.currency};
 ledger.items.push(item);if(quantity>0)ledger.movements.unshift({kind:'opening',id:item.id,name:item.name,unit,qty:quantity,cost:Math.round(quantity*price/item.basis),currency:item.currency,at});
 return item;
}
export function receiveMaterial(db,id,{quantity,price,reference},at=Date.now()){
 const ledger=initializeMaterials(db),m=ledger.items.find(i=>i.id===id);
 if(!m||!requiredInt(quantity,1)||!requiredInt(price,0,1e7)||!requiredInt(m.quantity+quantity,-1e8))throw Error('Enter a valid received quantity and price.');
 m.quantity+=quantity;m.price=price;m.currency=db.settings.currency;
 ledger.movements.unshift({kind:'receipt',id:m.id,name:m.name,unit:m.unit,qty:quantity,cost:Math.round(quantity*price/m.basis),currency:m.currency,reference:String(reference||'').trim().slice(0,80),at});return m;
}
export function saveRecipe(db,id,raw){
 const ledger=initializeMaterials(db);
 if(!db.products.some(p=>p.id===id))throw Error('Product not found.');
 const recipe={};
 for(const [material,quantity] of Object.entries(raw)){
  if(!ledger.items.some(m=>m.id===material)||!requiredInt(quantity,0,1e6))throw Error('Enter valid recipe quantities.');
  if(quantity>0)recipe[material]=quantity;
 }
 ledger.recipes[id]=recipe;return recipe;
}
function planSale(db,ticket){
 const ledger=initializeMaterials(db),combined=new Map(),lineCosts=new Map();
 for(const [pid,qty] of Object.entries(ticket.cart)){
  const recipe=ledger.recipes[pid]||{},ingredients=Object.entries(recipe);
  if(!requiredInt(qty,1,1e6))throw Error('Check item quantities.');
  if(!ingredients.length)continue;
  let lineTotal=0;
  for(const [id,amount] of ingredients){
   const m=ledger.items.find(i=>i.id===id),used=amount*qty;
   if(!m||!requiredInt(used,1))throw Error('A recipe has an unavailable material.');
   if(m.currency!==db.settings.currency)throw Error('Publish the '+m.name+' price in the current shop currency before selling.');
   const cost=Math.round(used*m.price/m.basis);
   const a=combined.get(id)||{id,name:m.name,unit:m.unit,qty:0,cost:0,currency:m.currency,price:m.price,basis:m.basis};
   a.qty+=used;a.cost+=cost;combined.set(id,a);lineTotal+=cost;
  }
  lineCosts.set(+pid,lineTotal);
 }
 for(const a of combined.values()){
  const m=ledger.items.find(i=>i.id===a.id);
  if(db.settings.allowNegativeStock!==true&&m.quantity<a.qty)throw Error('Not enough '+m.name+' for this recipe.');
 }
 return {ledger,combined:[...combined.values()],lineCosts};
}
export function withMaterialSale(db,ticket,complete){
 const p=planSale(db,ticket),o=complete();
 o.currency??=db.settings.currency;
 o.materialConsumption=p.combined.map(a=>({...a}));
 if(p.lineCosts.size){
  for(const line of o.lines)if(p.lineCosts.has(line.id))line.recordedCost=p.lineCosts.get(line.id);
  o.cost=o.lines.reduce((n,l)=>n+(l.recordedCost??l.cost*l.qty),0);o.profit=o.net-o.cost;
 }
 for(const a of p.combined){
  p.ledger.items.find(m=>m.id===a.id).quantity-=a.qty;
  p.ledger.movements.unshift({kind:'sale',orderId:o.id,at:o.date,...a});
 }
 return o;
}
export function withMaterialRefund(db,order,complete){
 const ledger=initializeMaterials(db),recorded=order?.materialConsumption||[];
 for(const r of recorded){const m=ledger.items.find(x=>x.id===r.id);if(!m||!requiredInt(m.quantity+r.qty,-1e8))throw Error('A material return cannot be recorded.');}
 const result=complete();
 for(const a of recorded){
  ledger.items.find(m=>m.id===a.id).quantity+=a.qty;
  ledger.movements.unshift({kind:'refund',orderId:result.id,at:result.refundAt,...a});
 }
 return result;
}
export function consumptionReport(db,from,to){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||from>to)throw Error('Choose a valid range.');
 const ledger=initializeMaterials(db), result=new Map();
 const relevant=ledger.movements.filter(m=>['sale','refund'].includes(m.kind)&&businessDay(m.at)>=from&&businessDay(m.at)<=to);
 for(const a of relevant){
  const key=a.id+'|'+a.currency,r=result.get(key)||{id:a.id,name:a.name,unit:a.unit,currency:a.currency,soldQty:0,returnedQty:0,netQty:0,netCost:0};
  if(a.kind==='sale'){r.soldQty+=a.qty;r.netQty+=a.qty;r.netCost+=a.cost}else{r.returnedQty+=a.qty;r.netQty-=a.qty;r.netCost-=a.cost}
  result.set(key,r);
 }
 return {rows:[...result.values()].sort((a,b)=>a.name.localeCompare(b.name)),movements:relevant.map(m=>({...m}))};
}
