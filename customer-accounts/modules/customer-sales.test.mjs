import test from 'node:test';
import assert from 'node:assert/strict';
import {empty,saveCustomer,saveProduct,saveInvoice,addReturn,assertState} from '../model.mjs';
import {customerItemSales,summarizeItemSalesRows} from './customer-sales.mjs';
import {reportSheets} from '../excel.mjs';
const initial=()=>{
 const db=empty();
 saveCustomer(db,{id:'B',name:'Branch',customerType:'branch',representatives:[{id:'R1',name:'Rep one'},{id:'R2',name:'Rep two'}]});
 saveCustomer(db,{id:'D',name:'Direct',customerType:'direct',representatives:[]});
 saveCustomer(db,{id:'L',name:'Legacy'});
 saveProduct(db,{id:'P',name:'Product',price:250});
 return db;
};
const post=(db,id,c,rep,date='2026-11-30')=>saveInvoice(db,{id,customerId:c,representativeId:rep,date,due:date,taxRate:0,lines:[{productId:'P',qty:2,price:250}]});
test('branch invoice requires a representative belonging to that customer; legacy and direct remain usable',()=>{
 const db=initial();assert.throws(()=>post(db,'X','B',''),/مندوب/);assert.throws(()=>post(db,'X','B','foreign'),/مندوب/);assert.throws(()=>post(db,'X','D','R1'),/مندوب/);
 assert.equal(post(db,'I','B','R1').representativeName,'Rep one');assert.equal(post(db,'D1','D','').customerType,'direct');assert.equal(post(db,'L1','L','').customerType,undefined);assertState(db);
});
test('same item daily/monthly by customer and rep, returns on actual day, master edits preserve historical attribution',()=>{
 const db=initial();post(db,'I','B','R1');post(db,'I2','B','R2','2026-12-01');post(db,'D1','D','','2026-12-01');
 addReturn(db,{id:'RT',invoiceId:'I',date:'2026-12-01',lines:[{lineId:'1',qty:1}]});
 saveCustomer(db,{...db.customers[0],name:'Renamed',representatives:[{id:'R1',name:'Renamed rep'}]});
 const r=customerItemSales(db,{from:'2026-11-01',to:'2026-12-31',grain:'month'});
 assert.deepEqual(r.totals,{sales:1500,returns:250,netSales:1250});
 const back=r.rows.find(x=>x.period==='2026-12'&&x.representativeId==='R1');assert.equal(back.netQuantity,-1);assert.equal(back.netSales,-250);assert.equal(back.representativeName,'Rep one');assert.equal(back.customerName,'Branch');
 const day=customerItemSales(db,{from:'2026-12-01',to:'2026-12-01',customerId:'B',productId:'P',representativeId:'R2'});
 assert.equal(day.rows.length,1);assert.equal(day.totals.netSales,500);
 assertState(db);const sheets=reportSheets(db,'2026-12-31','2026-11-01');assert.ok(sheets.some(s=>s.name==='مبيعات أصناف العملاء شهري'&&s.rows.length===4));
});
test('old workbook updates cannot erase a typed profile, replica IDs need not be global',()=>{
 const db=initial();const old=db.customers[0];saveCustomer(db,{id:'B',name:'New name',start:old.start,opening:old.opening});assert.equal(old.customerType,'branch');assert.equal(old.representatives.length,2);
 assert.throws(()=>saveCustomer(db,{...old,representatives:[{id:'R',name:'One'},{id:'R',name:'Two'}]}),/مكرر/);
});

test('same representative code stays branch-scoped, renamed products and customers aggregate by stable IDs',async()=>{
 const db=initial();
 saveCustomer(db,{id:'B2',name:'Another branch',customerType:'branch',representatives:[{id:'R1',name:'Other rep'}]});
 post(db,'I','B','R1','2026-12-01');
 saveCustomer(db,{...db.customers[0],name:'New branch name',representatives:[{id:'R1',name:'New rep name'}]});
 saveProduct(db,{id:'P',name:'New product name',price:250});
 post(db,'I2','B','R1','2026-12-02');post(db,'I3','B2','R1','2026-12-02');
 const report=customerItemSales(db,{from:'2026-12-01',to:'2026-12-31',grain:'month'});
 assert.equal(report.rows.length,2);
 const group=report.rows.find(r=>r.customerId==='B');assert.equal(group.sales,1000);assert.equal(group.soldQuantity,4);assert.deepEqual(group.customerNames,['Branch','New branch name']);assert.deepEqual(group.productNames,['Product','New product name']);
 const {salesCollectionsReport}=await import('./reports.mjs');
 const reps=salesCollectionsReport(db,{from:'2026-12-01',to:'2026-12-31'}).byRepresentative;
 assert.equal(reps.length,2);assert.deepEqual(reps.map(r=>r.sales).sort((a,b)=>a-b),[500,1000]);
});

test('filtered report monetary summaries include later returns only for selected rows and zero on no matches',()=>{
 const db=initial();saveProduct(db,{id:'Q',name:'Other item',price:20000});
 const inv=saveInvoice(db,{id:'F',customerId:'B',representativeId:'R1',date:'2026-12-01',due:'2026-12-01',taxRate:0,lines:[{productId:'P',qty:40,price:250},{productId:'Q',qty:1,price:20000}]});
 addReturn(db,{id:'RET',invoiceId:inv.id,date:'2026-12-02',lines:[{lineId:inv.lines[0].id,qty:10}]});
 const report=customerItemSales(db,{from:'2026-12-01',to:'2026-12-31'});
 assert.deepEqual(report.totals,{sales:30000,returns:2500,netSales:27500});
 assert.deepEqual(summarizeItemSalesRows(report.rows.filter(r=>r.productId==='P')),{sales:10000,returns:2500,netSales:7500});
 assert.deepEqual(summarizeItemSalesRows([]),{sales:0,returns:0,netSales:0});
 assert.throws(()=>summarizeItemSalesRows([{sales:Number.MAX_SAFE_INTEGER,returns:0},{sales:1,returns:0}]),/النطاق/);
});
