import test from 'node:test';
import assert from 'node:assert/strict';
import {restaurantSeed} from './restaurant.mjs';
import {openShift,settleInShift,closeShift} from './shifts.mjs';
import {businessDay,dailyReport,closeBusinessDay} from './daily.mjs';
const now=Date.parse('2026-12-06T17:00:00Z'), sale={service:'takeaway',cart:{1:1},discount:0,payment:'Cash',customer:'Demo'};
test('day close combines shifts, saves figures without recalculating, and blocks opening later in the closed date',()=>{
 const db=restaurantSeed(now), date=businessDay(now), a=openShift(db,{operator:'First',float:10000},now);
 const o=settleInShift(db,sale,null);closeShift(db,{counted:10000+o.total},now+1000);
 const b=openShift(db,{operator:'Second',float:6000},now+2000);
 assert.equal(dailyReport(db,date,now+2000).pending,1);
 assert.throws(()=>closeBusinessDay(db,date,{operator:'Manager'},now+2000),/remaining shifts/);
 const p=settleInShift(db,{...sale,payment:'Card'},null);closeShift(db,{counted:6050,note:'count difference'},now+3000);
 assert.throws(()=>closeBusinessDay(db,date,{operator:'Manager'},now+4000),/cash differences/);
 const z=closeBusinessDay(db,date,{operator:'Manager',note:'Second cashier counted fifty cents extra'},now+4000);
 assert.equal(z.totals[0].cash,o.total);assert.equal(z.totals[0].card,p.total);assert.equal(z.totals[0].variance,50);
 assert.deepEqual(z.shiftRows.map(x=>x.id),[b.id,a.id]);
 b.snapshot.cash+=4000;z.totals[0].net=0;
 assert.equal(dailyReport(db,date,now+5000).totals[0].net,o.total+p.total);
 assert.throws(()=>openShift(db,{operator:'Noor',float:0},now+5000),/day has been closed/);
});
test('the Cairo date changes at local midnight, but a cross-midnight shift stays on its opening date',()=>{
 const before=Date.parse('2026-12-06T21:59:30Z'),after=Date.parse('2026-12-06T22:01:00Z');
 assert.equal(businessDay(before),'2026-12-06');assert.equal(businessDay(after),'2026-12-07');
 const db=restaurantSeed(before);openShift(db,{operator:'Evening',float:5000},before);closeShift(db,{counted:5000},after);
 assert.equal(dailyReport(db,'2026-12-06',after).shiftRows.length,1);
 assert.equal(dailyReport(db,'2026-12-07',after).shiftRows.length,0);
 assert.throws(()=>closeBusinessDay(db,'2026-12-07',{operator:'Manager'},after),/no saved shifts/);
});
test('different currencies never sum into a single balance',()=>{
 const db=restaurantSeed(now);openShift(db,{operator:'First',float:8000},now);closeShift(db,{counted:8000},now+1000);
 db.settings.currency='EGP';openShift(db,{operator:'Second',float:5000},now+2000);closeShift(db,{counted:5000},now+3000);
 const z=closeBusinessDay(db,businessDay(now),{operator:'Manager'},now+4000);
 assert.deepEqual(z.totals.map(c=>[c.currency,c.expectedCash]).sort(),[['EGP',5000],['USD',8000]]);
});
