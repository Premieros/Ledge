import test from 'node:test';
import assert from 'node:assert/strict';
import {seed,sell,refund,receivePO,totals,metrics,filterOrders,day} from './model.mjs';
test('sale prices are calculated in cents, discount precedes tax, and refund restores stock only once',()=>{
 const db=seed(),p=db.products[0],stock=p.stock,o=sell(db,{cart:{[p.id]:1},discount:10,customer:' Test ',payment:'Card'});
 assert.equal(o.total,Math.round(p.price*.9*1.085));assert.equal(o.customer,'Test');
 assert.equal(p.stock,stock-1);refund(db,o.id);assert.equal(p.stock,stock);assert.throws(()=>refund(db,o.id));
});
test('invalid tickets leave balances and order history unchanged',()=>{
 const db=seed(),before=JSON.stringify(db);assert.throws(()=>sell(db,{cart:{1:1,8:100}}));assert.throws(()=>sell(db,{cart:{}}));assert.equal(JSON.stringify(db),before);
});
test('receiving outstanding purchase order updates stock exactly once',()=>{
 const db=seed(),p=db.products[0],stock=p.stock;assert.equal(receivePO(db,1001).status,'Received');assert.equal(p.stock,stock+6);assert.throws(()=>receivePO(db,1001))
});
test('returns reduce revenue in their actual period even if sale predates it',()=>{
 const now=Date.now(), db=seed(now),p=db.products[0],o=sell(db,{cart:{[p.id]:1}},now-10*day);refund(db,o.id,now);const m=metrics([o],7,now);assert.equal(m.sales.length,0);assert.equal(m.net,-p.price);assert.equal(m.units,-1)
});
test('status, channel and order search work together; monetary sort uses numeric values',()=>{
 const db=seed();const o=db.orders.find(x=>x.status==='To ship');assert.equal(filterOrders(db.orders,{status:'To ship',channel:'Online',search:'#'+o.id})[0].id,o.id);
 const l=filterOrders(db.orders,{sort:'total',asc:true});assert.ok(l[0].total<=l.at(-1).total);assert.equal(totals([],15,8.5).total,0)
});
