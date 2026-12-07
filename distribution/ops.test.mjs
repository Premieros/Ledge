import test from 'node:test';
import assert from 'node:assert/strict';
import {seed,transact,offset,onHand,vanLoc,available,saleDue,refundDue} from './ops.mjs';
const now=Date.parse('2026-12-07T10:00:00Z'), off=d=>offset(d,now);
const go=(s,type,args)=>transact(s,type,args,now);
const produce=(s,p='tea',qty=100,days=60)=>go(s,'produce',{product:p,qty,mfg:off(-1),exp:off(days)});
test('factory production records expiry and credits warehouse',()=>{
 let s=produce(seed(now));const l=s.lots[0];assert.equal(onHand(s,l.id,'factory'),100);
 assert.throws(()=>go(s,'produce',{product:'tea',qty:4,mfg:off(-3),exp:off(-1)}));
});
test('factory transfer distinguishes transit from branch receipt and cannot receive twice',()=>{
 let s=produce(seed(now)),l=s.lots[0].id;
 s=go(s,'transfer',{to:'cairo',vehicle:'f01',lot:l,qty:24});
 const id=s.transfers[0].id;
 assert.equal(onHand(s,l,'factory'),76);assert.equal(onHand(s,l,'cairo'),0);
 s=go(s,'receive',{id});
 assert.equal(onHand(s,l,'cairo'),24);assert.throws(()=>go(s,'receive',{id}));
 assert.throws(()=>go(s,'transfer',{to:'cairo',vehicle:'c01',lot:l,qty:1}));
});
test('late delivery puts expired stock into quarantine, not branch stock',()=>{
 let s=produce(seed(now),'tea',40,1),l=s.lots[0].id;
 s=go(s,'transfer',{to:'cairo',vehicle:'f01',lot:l,qty:30});
 s=transact(s,'receive',{id:s.transfers[0].id},now+2*86400000);
 assert.equal(onHand(s,l,'cairo'),0);assert.equal(onHand(s,l,'hold:cairo'),30);
});
test('factory and branch vehicles have separate lots, operate against their home warehouses only',()=>{
 let s=produce(seed(now)),l=s.lots[0].id;
 assert.throws(()=>go(s,'load',{vehicle:'c01',lot:l,qty:1}));
 s=go(s,'load',{vehicle:'f02',lot:l,qty:30});
 assert.equal(onHand(s,l,'factory'),70);assert.equal(onHand(s,l,vanLoc('f02')),30);
 s=go(s,'unload',{vehicle:'f02',lot:l,qty:5});
 assert.equal(onHand(s,l,'factory'),75);assert.equal(onHand(s,l,vanLoc('f02')),25);
});
test('van sales allocate earliest usable lots first, rejects wrong branch or overstocks',()=>{
 let s=produce(seed(now),'tea',60,3),early=s.lots[0].id;s=produce(s,'tea',60,20);const late=s.lots[0].id;
 for(const l of [late,early])s=go(s,'load',{vehicle:'f02',lot:l,qty:30});
 const sale={vehicle:'f02',customer:'w05',product:'tea',qty:35,pay:'credit'};
 assert.throws(()=>go(s,'sale',{...sale,customer:'w01'}));assert.throws(()=>go(s,'sale',{...sale,qty:61}));
 s=go(s,'sale',sale);assert.deepEqual(s.sales[0].lines,[{lot:early,qty:30},{lot:late,qty:5}]);
 assert.equal(available(s,vanLoc('f02'),'tea',off(0)),25);
});
test('invoice collection uses integer cents and rejects overcollection',()=>{
 let s=seed(now),o=s.sales.find(o=>saleDue(o)>0),due=saleDue(o);
 assert.throws(()=>go(s,'collect',{id:o.id,amount:due+1}));s=go(s,'collect',{id:o.id,amount:due});
 assert.equal(saleDue(s.sales.find(a=>a.id===o.id)),0);
});
test('returns trace lot, block duplicates, quarantine stock and show amount to refund',()=>{
 let s=seed(now),o=s.sales.find(o=>o.collected===o.qty*o.price),line=o.lines[0];
 s=go(s,'return',{id:o.id,lot:line.lot,qty:line.qty,reason:'damaged'});
 assert.equal(onHand(s,line.lot,'hold:'+o.branch),line.qty);
 const updated=s.sales.find(a=>a.id===o.id);assert.equal(saleDue(updated),0);assert.equal(refundDue(updated),o.collected);
 assert.throws(()=>go(s,'return',{id:o.id,lot:line.lot,qty:1,reason:'expired'}));
});
test('customer collections and treasury deposits are distinct; can close with a documented cash variance',async()=>{
 const {repCash,cashBalance,branchStockSummary,reportPeriod}=await import('./ops.mjs');
 let s=seed(now);const before=repCash(s,'a01'), treasury=cashBalance(s,'alex');
 assert.ok(before>0&&treasury>0);
 s=go(s,'deposit',{vehicle:'a01',amount:before});
 assert.equal(repCash(s,'a01'),0);assert.equal(cashBalance(s,'alex'),treasury+before);
 assert.throws(()=>go(s,'deposit',{vehicle:'a01',amount:1}));
 assert.throws(()=>go(s,'cashOut',{branch:'alex',amount:treasury+before+1,category:'fuel',note:'وقود'}));
 const b=branchStockSummary(s,'alex').find(x=>x.product==='cocoa');
 s=go(s,'count',{branch:'alex',product:'cocoa',store:b.store,vans:b.vans-1});
 assert.equal(s.counts[0].variance,-1);assert.equal(branchStockSummary(s,'alex').find(x=>x.product==='cocoa').book,b.book);
 assert.equal(reportPeriod(s,'alex',off(0),off(0)).deposits,300000+before);
 assert.throws(()=>go(s,'close',{branch:'alex',amount:0}));
 s=go(s,'close',{branch:'alex',amount:0,note:'فرق اختبار'});
 assert.equal(s.closed[0].expected,treasury+before);assert.equal(s.closed[0].delta,-(treasury+before));
 assert.throws(()=>go(s,'count',{branch:'alex',product:'cocoa',store:0,vans:0}));
 assert.throws(()=>go(s,'close',{branch:'alex',amount:0,note:'فرق اختبار'}));
});
test('inter-warehouse transfer and receipt never count as branch sales',async()=>{
 const {reportPeriod}=await import('./ops.mjs');
 let s=seed(now);const before=reportPeriod(s,'cairo',off(0),off(0));
 const id=s.lots.find(x=>x.product==='tea'&&onHand(s,x.id,'factory')>10).id;
 s=go(s,'transfer',{to:'cairo',vehicle:'f01',lot:id,qty:10});
 assert.deepEqual(reportPeriod(s,'cairo',off(0),off(0)),before);
 s=go(s,'receive',{id:s.transfers[0].id});
 assert.deepEqual(reportPeriod(s,'cairo',off(0),off(0)),before);
 const a=s.sales.find(o=>o.branch==='cairo');
 s=go(s,'collect',{id:a.id,amount:100});
 const after=reportPeriod(s,'cairo',off(0),off(0));
 assert.equal(after.net,before.net);assert.equal(after.collections,before.collections+100);
});
