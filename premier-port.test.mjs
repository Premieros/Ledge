import test from 'node:test';
import assert from 'node:assert/strict';
import {seed,sell} from './model.mjs';
import {restaurantSeed,ticketTotal,settleTicket} from './restaurant.mjs';
import {customerHistory,customerNames} from './customer-history.mjs';

test('discount cap applies before stock changes on either direct or split checkout',()=>{
 const a=seed();a.settings.maxDiscount=5.5;
 const stock=a.products[0].stock;
 assert.throws(()=>sell(a,{cart:{1:1},discount:6}),/Discount/);
 assert.equal(a.products[0].stock,stock);
 assert.throws(()=>sell(a,{cart:{1:1},discount:1.234}),/Discount/);
 assert.equal(sell(a,{cart:{1:1},discount:5.5}).discount,5.5);
 const b=restaurantSeed();b.settings.maxDiscount=0;
 const ticket={cart:{[b.products[0].id]:1},discount:1,service:'takeaway',payment:'Cash'};
 assert.throws(()=>ticketTotal(b,ticket),/Discount/);
 assert.throws(()=>settleTicket(b,ticket,null,[{method:'Cash',amount:2},{method:'Card',amount:3}]),/Discount/);
});
test('customer history uses Cairo sale and refund dates, separates currencies and never merges names',()=>{
 const at=Date.parse('2026-07-02T20:59:00Z'),tomorrow=at+60000;
 const orders=[
  {id:1,customer:'Ali',currency:'EGP',date:at,refundAt:tomorrow,total:900},
  {id:2,customer:'Ali',currency:'USD',date:at,total:200},
  {id:3,customer:'Ali',date:at,total:400},
  {id:4,customer:'ALI',currency:'EGP',date:at,total:800},
  {id:5,customer:'Walk-in',currency:'EGP',date:at,total:300},
 ];
 assert.deepEqual(customerNames(orders).sort(),['ALI','Ali']);
 const d=customerHistory(orders,'Ali','2026-07-02','2026-07-02');
 assert.equal(d.rows.length,3);assert.equal(d.rows.find(x=>x.id===3).currency,null);
 assert.deepEqual(Object.fromEntries(d.totals),{EGP:900,USD:200});
 const r=customerHistory(orders,'Ali','2026-07-03','2026-07-03');
 assert.deepEqual(r.rows.map(x=>[x.id,x.kind,x.amount]),[[1,'Refund',-900]]);
 assert.deepEqual(customerHistory(orders,'Walk-in','2026-07-02','2026-07-03'),{rows:[],totals:[]});
});
