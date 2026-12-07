import test from 'node:test';
import assert from 'node:assert/strict';
import {outletName,outletSnapshots,dailyForMonth,compareOutlets,calendarMonths,addSources} from './branch-batch.mjs';
const f=(name,digest,daily)=>({name,digest,daily});
const row=(date,sales,deposit,debt)=>({date,sales,deposit,debt});
test('normalizes versioned filenames and groups outlets separately',()=>{
 assert.equal(outletName('تقرير فرع مثال شهر ديسمبر2026 (1).xlsx'),'مثال');
 assert.equal(outletSnapshots([f('أسيوط نوفمبر',1,[]),f('اسيوط ديسمبر',2,[])]).length,1);
});
test('calendar picks recorded months and avoids duplicating an overlapping day',()=>{
 const a=f('فرع أ نوفمبر','a',[row('2026-11-30',100,25,80),row('2026-12-01',50,10,90),row('2027-01-01',0,0,90)]);
 const b=f('فرع ا ديسمبر','b',[row('2026-12-01',0,0,90),row('2026-12-02',150,50,190)]);
 const c=f('فرع ب ديسمبر','c',[row('2026-12-01',70,20,50)]);
 assert.deepEqual(calendarMonths([a,b,c]),['2026-12','2026-11']);
 assert.equal(dailyForMonth([a,b],'2026-12').length,2);
 assert.deepEqual(compareOutlets([a,b,c],'2026-12').map(x=>[x.sales,x.deposit,x.debt,x.debtDate]),[[200,60,190,'2026-12-02'],[70,20,50,'2026-12-01']]);
});
test('a missing balance stays unavailable and exact file duplicates are skipped',()=>{
 const a=f('فرع ج','c',[row('2026-12-01',0,0,null)]);
 assert.equal(compareOutlets([a],'2026-11')[0].sales,null);
 assert.equal(compareOutlets([a],'2026-12')[0].debt,null);
 assert.deepEqual(addSources([a],[{...a,name:'renamed'}]),{files:[a],added:0,duplicate:1});
});
