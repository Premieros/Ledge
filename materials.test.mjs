import test from 'node:test';
import assert from 'node:assert/strict';
import {restaurantSeed} from './restaurant.mjs';
import {openShift,settleInShift,refundInShift} from './shifts.mjs';
import {initializeMaterials, receiveMaterial,saveRecipe,consumptionReport} from './materials.mjs';
import {businessDay} from './daily.mjs';
const sale={service:'takeaway',cart:{1:2},discount:0,payment:'Cash',customer:'Demo'};
test('deducts recipe materials and persists historic unit prices; refunds reverse original cost',()=>{
 const db=restaurantSeed(), l=initializeMaterials(db), veg=l.items.find(m=>m.id==='veg'),opening=veg.quantity;
 openShift(db,{operator:'Demo',float:5000});
 const o=settleInShift(db,sale,null), date=businessDay();const row=()=>consumptionReport(db,date,date).rows.find(x=>x.id==='veg');
 assert.equal(veg.quantity,opening-480);assert.equal(row().netQty,480);assert.equal(row().netCost,154);
 assert.equal(o.cost,o.materialConsumption.reduce((n,x)=>n+x.cost,0));assert.equal(o.profit,o.net-o.cost);
 receiveMaterial(db,'veg',{quantity:1000,price:2000,reference:'Test'});saveRecipe(db,1,{veg:5});
 assert.equal(row().netCost,154);
 refundInShift(db,o.id);assert.equal(row().returnedQty,480);assert.equal(row().netCost,0);assert.equal(veg.quantity,opening+1000);
 assert.throws(()=>refundInShift(db,o.id),/twice/);assert.equal(veg.quantity,opening+1000);
});
test('insufficient material stock rejects checkout before writing the order or deducting items',()=>{
 const db=restaurantSeed(), l=initializeMaterials(db), veg=l.items.find(m=>m.id==='veg');veg.quantity=5;
 openShift(db,{operator:'Demo',float:5000});
 const n=db.orders.length, stock=db.products[0].stock;
 assert.throws(()=>settleInShift(db,sale,null),/Not enough Vegetables/);
 assert.equal(db.orders.length,n);assert.equal(db.products[0].stock,stock);assert.equal(l.movements.length,0);
});
test('same material used on multiple dishes is validated in aggregate and zero price is valid',()=>{
 const db=restaurantSeed(), l=initializeMaterials(db), veg=l.items.find(m=>m.id==='veg');
 openShift(db,{operator:'Demo',float:5000});
 saveRecipe(db,1,{veg:50});saveRecipe(db,2,{veg:50});veg.quantity=60;
 assert.throws(()=>settleInShift(db,{...sale,cart:{1:1,2:1}},null),/Not enough Vegetables/);
 receiveMaterial(db,'veg',{quantity:50,price:0});
 const o=settleInShift(db,{...sale,cart:{1:1,2:1}},null);
 assert.equal(o.materialConsumption[0].cost,0);assert.equal(veg.quantity,10);
});
