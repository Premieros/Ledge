import test from 'node:test';
import assert from 'node:assert/strict';
import {restaurantSeed,holdTicket,ticketTotal} from './restaurant.mjs';
import {openShift,settleInShift,refundInShift} from './shifts.mjs';
import {initializeMaterials,receiveMaterial} from './materials.mjs';
import {translateText} from './locale.mjs';
const ticket={service:'takeaway',cart:{1:1},discount:0,payment:'Cash',customer:'Demo'};
test('default policy rejects zero product stock; enabling records a real negative balance',()=>{
 const db=restaurantSeed(),p=db.products[0];p.stock=0;
 openShift(db,{operator:'Demo',float:0});
 assert.equal(db.settings.allowNegativeStock,false);
 assert.throws(()=>holdTicket(db,ticket,null),/Not enough stock/);
 assert.throws(()=>ticketTotal(db,ticket),/availability/);
 const oldCount=db.orders.length;
 assert.throws(()=>settleInShift(db,ticket,null),/availability/);assert.equal(db.orders.length,oldCount);
 db.settings.allowNegativeStock=true;const o=settleInShift(db,ticket,null);
 assert.equal(p.stock,-1);assert.equal(db.orders.length,oldCount+1);
 db.settings.allowNegativeStock=false;
 assert.throws(()=>settleInShift(db,ticket,null),/availability/);
 refundInShift(db,o.id);assert.equal(p.stock,0);
});
test('material shortage blocks by default, explicit permission allows deduction, receipts and refunds can partially repay the negative balance',()=>{
 const db=restaurantSeed(),l=initializeMaterials(db),veg=l.items.find(m=>m.id==='veg');veg.quantity=0;
 openShift(db,{operator:'Demo',float:0});assert.throws(()=>settleInShift(db,ticket,null),/Vegetables/);
 db.settings.allowNegativeStock=true;
 const a=settleInShift(db,ticket,null);settleInShift(db,ticket,null);
 assert.equal(veg.quantity,-480);
 db.settings.allowNegativeStock=false;receiveMaterial(db,'veg',{quantity:40,price:320});assert.equal(veg.quantity,-440);
 refundInShift(db,a.id);assert.equal(veg.quantity,-200);
});
test('Arabic locale translates controls, statuses, and dynamic totals without changing unknown names',()=>{
 assert.equal(translateText('Settings'),'الإعدادات');
 assert.equal(translateText('● Refunded'),'● مرتجع');
 assert.equal(translateText('Charge $7.05'),'تحصيل $7.05');
 assert.equal(translateText('Custom Guest'),'Custom Guest');
});
