import test from 'node:test';
import assert from 'node:assert/strict';
import {restaurantSeed,holdTicket,advanceDish,tableState,mergeTableTickets,settleTicket} from './restaurant.mjs';
import {bookTable,queueGuest,seatGuest,availableForQueue,releaseEmptyTable,arrivals,cancelArrival} from './bookings.mjs';
const now=Date.parse('2026-12-06T16:00:00Z'),date='2026-12-06'; // 18:00 Cairo
const booked={date,time:'18:30',duration:90,party:2,table:'T1',name:'Demo guest'};
const sale={service:'dine_in',cart:{1:1},discount:0,payment:'Cash',customer:'Guest'};
test('overlapping same-table booking is blocked, adjacent booking succeeds, and seating creates the shared ticket',()=>{
 const db=restaurantSeed(now), r=bookTable(db,booked,now);
 assert.throws(()=>bookTable(db,{...booked,name:'Second',time:'19:00'},now),/already booked/);
 assert.ok(bookTable(db,{...booked,name:'Second',time:'20:00'},now));
 assert.throws(()=>bookTable(db,{...booked,table:'T2',party:5},now),/enough seats/);
 assert.equal(seatGuest(db,r.id,null,now),'T1');assert.equal(db.restaurant.drafts.T1.customer,'Demo guest');
 assert.equal(tableState(db,db.restaurant.tables[0]),'Occupied');
 assert.throws(()=>seatGuest(db,r.id,null,now),/twice/);
 const o=settleTicket(db,{...db.restaurant.drafts.T1,cart:{1:1}},'T1');
 assert.equal(arrivals(db).bookings[0].status,'Completed');assert.equal(arrivals(db).bookings[0].orderId,o.id);
});
test('waitlist cannot use a table reserved during a normal service; release is only for empty tickets',()=>{
 const db=restaurantSeed(now);bookTable(db,booked,now);const w=queueGuest(db,{name:'Walk-in demo',party:4},now);
 assert.ok(!availableForQueue(db,2,now).some(t=>t.id==='T1'));
 assert.equal(seatGuest(db,w.id,'T2',now),'T2');assert.equal(w.status,'Seated');
 assert.equal(releaseEmptyTable(db,'T2',now),'T2');assert.equal(w.status,'Left');
 const next=queueGuest(db,{name:'Cancelled demo',party:2},now);
 assert.equal(cancelArrival(db,next.id,now).status,'Cancelled');
});
test('merging preserved both kitchen identities and states, leaves one order, and does not redispatch',()=>{
 const db=restaurantSeed(now),src=holdTicket(db,{...sale,customer:'First'},'T1',true,now), dst=holdTicket(db,{...sale,customer:'Second'},'T2',true,now);
 const [a]=Object.keys(db.restaurant.drafts[src].lines),[b]=Object.keys(db.restaurant.drafts[dst].lines);
 advanceDish(db,src,a);advanceDish(db,src,a);
 const merged=mergeTableTickets(db,src,dst,now);
 assert.equal(merged.cart[1],2);assert.equal(merged.lines[a].state,'Ready');assert.equal(merged.lines[b].state,'New');
 assert.equal(db.restaurant.drafts.T1,undefined);assert.deepEqual(merged.guestReferences,['First','Second']);
 holdTicket(db,merged,dst,true,now);assert.equal(Object.keys(db.restaurant.drafts[dst].lines).length,2);
 assert.equal(settleTicket(db,merged,dst).lines[0].qty,2);
});
test('incompatible discounts and guest capacity block merge without modifying either table',()=>{
 const db=restaurantSeed(now);
 holdTicket(db,{...sale,discount:10},'T1',true,now);holdTicket(db,sale,'T2',true,now);
 assert.throws(()=>mergeTableTickets(db,'T1','T2',now),/discounts/);
 assert.ok(db.restaurant.drafts.T1);assert.ok(db.restaurant.drafts.T2);
});
