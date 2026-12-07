import test from 'node:test';
import assert from 'node:assert/strict';
import {restaurantSeed,holdTicket,moveTableTicket} from './restaurant.mjs';
import {bookTable,availableForQueue} from './bookings.mjs';
import {activeTables,floorImage,setFloorImage,tablePosition,moveTableMarker,archiveTable,addFloorTable} from './floor-layout.mjs';

test('independent room photos and table positions survive a round trip; removing the photo preserves the layout',()=>{
 const db=restaurantSeed();const hero={src:'data:image/jpeg;base64,AA==',ratio:1.5};
 setFloorImage(db,'Main room',hero);
 assert.throws(()=>setFloorImage(db,'Terrace',{src:'data:image/svg+xml;base64,AA==',ratio:2}),/valid floor/);
 const table=addFloorTable(db,'Main room','Window seat',4);
 assert.throws(()=>addFloorTable(db,'Main room','window seat',4),/already exists/);
 moveTableMarker(db,table.id,41.7,150);
 const copy=JSON.parse(JSON.stringify(db));assert.deepEqual(floorImage(copy,'Main room'),hero);
 assert.equal(floorImage(copy,'Terrace'),null);
 setFloorImage(copy,'Main room',null);
 assert.equal(floorImage(copy,'Main room'),null);
 assert.deepEqual(tablePosition(copy.restaurant.tables.at(-1),0,1),{x:41.7,y:100});
});
test('archiving keeps history and blocks both bookings and new tickets until restored',()=>{
 const db=restaurantSeed(),id=db.restaurant.tables[0].id,now=Date.parse('2026-12-06T08:00:00Z');
 const b={name:'Guest',party:2,table:id,date:'2026-12-07',time:'12:00',duration:60};
 const booking=bookTable(db,b,now);assert.throws(()=>archiveTable(db,id,true,now),/booking/);
 booking.status='Completed';
 archiveTable(db,id,true,now);
 assert.equal(db.restaurant.reservations[0].table,id);assert.ok(!activeTables(db).some(t=>t.id===id));
 assert.ok(!availableForQueue(db,2,now).some(t=>t.id===id));
 assert.throws(()=>bookTable(db,b,now),/enough seats/);
 const draft={cart:{1:1},service:'dine_in',discount:0,payment:'Cash'};
 assert.throws(()=>holdTicket(db,draft,id),/Restore this table/);
 const src=db.restaurant.tables[1].id;holdTicket(db,draft,src);
 assert.throws(()=>moveTableTicket(db,src,id),/Select another table/);
 archiveTable(db,id,false,now);assert.ok(activeTables(db).some(t=>t.id===id));
 moveTableTicket(db,src,id);assert.throws(()=>archiveTable(db,id,true,now),/open order/);
});
