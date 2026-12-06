import test from 'node:test';
import assert from 'node:assert/strict';
import {restaurantSeed, holdTicket, tableState, advanceDish, settleTicket, equalShares, ticketTotal, moveTableTicket} from './restaurant.mjs';
const ticket={service:'dine_in',cart:{1:2},notes:{1:'No garnish'},discount:0,payment:'Cash',customer:'Demo guest'};
test('held table, kitchen workflow, then settlement update the correct table and stock',()=>{
 const db=restaurantSeed(),[table]=db.restaurant.tables, p=db.products[0], before=p.stock;
 assert.equal(tableState(db,table),'Available');
 holdTicket(db,ticket,table.id);
 assert.equal(tableState(db,table),'Occupied');
 assert.equal(p.stock,before);
 holdTicket(db,ticket,table.id,true);
 holdTicket(db,ticket,table.id,true);
 const [line,...duplicates]=Object.values(db.restaurant.drafts[table.id].lines);
 assert.equal(duplicates.length,0);
 assert.equal(line.note,'No garnish');
 assert.equal(line.qty,2);
 assert.equal(tableState(db,table),'Sent');
 assert.equal(advanceDish(db,table.id,line.token),'Preparing');
 assert.equal(advanceDish(db,table.id,line.token),'Ready');
 assert.equal(tableState(db,table),'Ready');
 assert.equal(advanceDish(db,table.id,line.token),'Served');
 const order=settleTicket(db,ticket,table.id);
 assert.equal(order.table,table.name);
 assert.equal(order.lines[0].note,'No garnish');
 assert.equal(order.payment,'Cash');
 assert.equal(p.stock,before-2);
 assert.equal(tableState(db,table),'Available');
});
test('new dispatch sends only the added quantity and does not overwrite earlier notes',()=>{
 const db=restaurantSeed();holdTicket(db,ticket,'T1',true);
 const draft={...ticket,cart:{1:3},notes:{1:'Extra bread'}};
 holdTicket(db,draft,'T1',true);
 assert.deepEqual(Object.values(db.restaurant.drafts.T1.lines).map(x=>[x.qty,x.note]),[[2,'No garnish'],[1,'Extra bread']]);
 assert.throws(()=>holdTicket(db,{...ticket,cart:{1:1}},'T1',true),/Sent dishes/);
});
test('dine-in requires a real table; no integration reads or modifies an external store',()=>{
 const db=restaurantSeed(), original=db.orders.length;
 assert.throws(()=>settleTicket(db,ticket,null),/Choose a table/);
 assert.equal(db.orders.length,original);
});

test('uneven equal shares preserve every cent and a mixed settlement only deducts stock once',()=>{
 const db=restaurantSeed(), p=db.products[0], before=p.stock;
 const t={...ticket,cart:{1:1}}, total=ticketTotal(db,t);
 assert.deepEqual(equalShares(1001,3),[333,333,335]);
 holdTicket(db,t,'T1',true);
 const oldCount=db.orders.length;
 assert.throws(()=>settleTicket(db,t,'T1',[{method:'Cash',amount:1}]),/exact ticket total/);
 assert.equal(db.orders.length,oldCount);assert.equal(p.stock,before);
 const o=settleTicket(db,t,'T1',[{method:'Cash',amount:251},{method:'Card',amount:total-251}]);
 assert.equal(o.payment,'Mixed');assert.equal(o.payments[1].amount,total-251);
 assert.equal(db.orders.length,oldCount+1);assert.equal(p.stock,before-1);
});
test('table move preserves kitchen line IDs, statuses, and notes without redispatch',()=>{
 const db=restaurantSeed();holdTicket(db,ticket,'T1',true);const [token]=Object.keys(db.restaurant.drafts.T1.lines);
 advanceDish(db,'T1',token);advanceDish(db,'T1',token);
 assert.throws(()=>moveTableTicket(db,'T1','T5'),/reserved/);
 const moved=moveTableTicket(db,'T1','T2');
 assert.equal(moved.table,'Table 2');assert.equal(moved.lines[token].state,'Ready');assert.equal(moved.lines[token].note,'No garnish');
 assert.equal(db.restaurant.drafts.T1,undefined);assert.equal(db.restaurant.transfers.length,1);
 holdTicket(db,ticket,'T2',true);assert.deepEqual(Object.keys(db.restaurant.drafts.T2.lines),[token]);
});
test('cannot hide an already sent dish by removing it from the payload',()=>{
 const db=restaurantSeed();holdTicket(db,ticket,'T1',true);
 assert.throws(()=>holdTicket(db,{...ticket,cart:{2:1}},'T1',true),/Sent dishes/);
 assert.equal(Object.values(db.restaurant.drafts.T1.lines).length,1);
});
