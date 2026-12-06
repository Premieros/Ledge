import test from 'node:test';
import assert from 'node:assert/strict';
import {restaurantSeed,holdTicket,ticketTotal} from './restaurant.mjs';
import {activeShift,openShift,addCashMovement,settleInShift,refundInShift,closeShift,shiftReport} from './shifts.mjs';
const sale={service:'takeaway',cart:{1:1},discount:0,payment:'Cash',customer:'Demo',notes:{}};
test('one open shift, exact split sale accounting, float, payout, and immutable closing report',()=>{
 const db=restaurantSeed(), p=db.products[0], stock=p.stock;
 assert.throws(()=>settleInShift(db,sale,null),/Open a shift/);
 const shift=openShift(db,{operator:'Noor',float:20000});
 assert.throws(()=>openShift(db,{operator:'Second cashier',float:0}),/already open/);
 const total=ticketTotal(db,sale),cash=200;
 const o=settleInShift(db,sale,null,[{method:'Cash',amount:cash},{method:'Card',amount:total-cash}]);
 assert.equal(o.shiftId,shift.id);assert.equal(p.stock,stock-1);
 addCashMovement(db,{direction:'in',amount:2000,reason:'Change for drawer'});
 addCashMovement(db,{direction:'out',amount:500,reason:'Safe drop'});
 const x=shiftReport(db,shift.id);assert.equal(x.cash,cash);assert.equal(x.card,total-cash);assert.equal(x.expectedCash,21700);
 assert.throws(()=>closeShift(db,{counted:21800}),/note/);
 const z=closeShift(db,{counted:21800,note:'One unit extra'});assert.equal(z.variance,100);assert.equal(activeShift(db),null);
 o.total+=30000;assert.deepEqual(shiftReport(db,shift.id),z);
});
test('refund in the next shift is recorded there without rewriting the first shift',()=>{
 const db=restaurantSeed(), a=openShift(db,{operator:'First',float:10000}),o=settleInShift(db,sale,null);
 const original=closeShift(db,{counted:10000+o.total});
 const b=openShift(db,{operator:'Second',float:5000});refundInShift(db,o.id);
 assert.equal(shiftReport(db,b.id).refCash,o.total);assert.equal(shiftReport(db,b.id).expectedCash,5000-o.total);
 assert.deepEqual(shiftReport(db,a.id),original);
 assert.throws(()=>refundInShift(db,o.id),/twice/);
});
test('shift cannot close over a held ticket, and drawer movement cannot overdraw cash',()=>{
 const db=restaurantSeed();openShift(db,{operator:'Noor',float:5000});
 assert.throws(()=>addCashMovement(db,{direction:'out',amount:5100,reason:'Overdraw'}),/exceeds/);
 holdTicket(db,{...sale,service:'dine_in'},'T1',true);
 assert.throws(()=>closeShift(db,{counted:5000}),/open restaurant tickets/);
 assert.ok(activeShift(db));
});
