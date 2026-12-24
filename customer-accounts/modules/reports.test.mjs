import test from 'node:test';
import assert from 'node:assert/strict';
import {empty,saveCustomer,saveProduct,saveInvoice,voidInvoice,addReceipt,addCheque,chequeAction,addReturn,summary,invoiceBalance,postCustomerPayment,allocateCustomerAdvance,reverseCustomerPayment} from '../model.mjs';
import {salesCollectionsReport} from './reports.mjs';
const make=()=>{
 const db=empty();
 saveCustomer(db,{id:'C1',name:'Old customer',start:'2026-01-01'});
 saveCustomer(db,{id:'C2',name:'Other customer',start:'2026-01-01'});
 saveProduct(db,{id:'P1',name:'Old item',price:1000});
 saveProduct(db,{id:'P2',name:'Other item',price:500});
 const inv=saveInvoice(db,{id:'A',customerId:'C1',date:'2026-12-01',due:'2026-12-05',taxRate:10,lines:[{productId:'P1',qty:2,price:1000,discountRate:10},{productId:'P2',qty:1,price:500}]});
 inv.representativeId='R1';inv.representativeName='Recorded rep';
 const b=saveInvoice(db,{id:'B',customerId:'C2',date:'2026-12-04',due:'2026-12-10',taxRate:0,lines:[{productId:'P2',qty:1,price:500}]});
 saveInvoice(db,{id:'VOID',customerId:'C2',date:'2026-12-05',due:'2026-12-10',taxRate:0,lines:[{productId:'P1',qty:1,price:1000}]});voidInvoice(db,'VOID');
 addReceipt(db,{id:'D1',invoiceId:'A',date:'2026-12-06',amount:400,method:'نقدي'});
 addReceipt(db,{id:'D2',invoiceId:'B',date:'2026-12-06',amount:100,method:'بطاقة'});
 addReceipt(db,{id:'D3',invoiceId:'A',date:'2026-12-10',amount:300,method:'تحويل'});
 addCheque(db,{id:'CH1',invoiceId:'A',date:'2026-12-02',due:'2026-12-07',amount:1000,number:'1',bank:'B'});chequeAction(db,'CH1','cleared','2026-12-07');chequeAction(db,'CH1','returned','2026-12-08');
 addCheque(db,{id:'CH2',invoiceId:'B',date:'2026-12-05',due:'2026-12-07',amount:150,number:'2',bank:'B'});chequeAction(db,'CH2','returned','2026-12-08');
 addCheque(db,{id:'CH3',invoiceId:'A',date:'2026-12-06',due:'2026-12-07',amount:100,number:'3',bank:'B'});chequeAction(db,'CH3','cancelled','2026-12-08');
 addReturn(db,{id:'RET1',invoiceId:'A',date:'2026-12-08',lines:[{lineId:inv.lines[0].id,qty:1}]});
 // Current master data no longer matches recorded invoice and return snapshots.
 saveCustomer(db,{id:'C1',name:'Current customer',start:'2026-01-01'});
 saveProduct(db,{id:'P1',name:'Current item',price:9999});
 return db;
};
function frozen(o){if(o&&typeof o==='object'&&!Object.isFrozen(o)){for(const v of Object.values(o))frozen(v);Object.freeze(o)}return o}
test('historical snapshots, tax/discount, void exclusion and no guessed representatives',()=>{
 const db=frozen(make());const before=JSON.stringify(db);
 const report=salesCollectionsReport(db,{from:'2026-12-01',to:'2026-12-08'});
 assert.equal(report.summary.invoiceCount,2);
 assert.equal(report.summary.sales,3030);
 assert.equal(report.summary.returns,990);
 assert.equal(report.summary.netSales,2040);
 assert.equal(report.summary.soldQuantity,4);
 assert.equal(report.summary.returnedQuantity,1);
 assert.equal(report.byCustomer.find(x=>x.id==='C1').name,'Old customer');
 assert.equal(report.byItem.find(x=>x.id==='P1').name,'Old item');
 assert.equal(report.byRepresentative.find(x=>x.id==='R1').sales,2530);
 assert.equal(report.byRepresentative.find(x=>x.key==='missing').name,'مندوب غير محدد');
 assert.equal(report.byRepresentative.find(x=>x.key==='missing').sales,500);
 assert.equal(JSON.stringify(db),before);
});
test('inclusive receipt/cheque event dates, no double count and return after clearing only',()=>{
 const db=make();const report=salesCollectionsReport(db,{from:'2026-12-06',to:'2026-12-08'});
 assert.equal(report.summary.sales,0);assert.equal(report.summary.returns,990);
 assert.equal(report.summary.directCollections,500);assert.equal(report.summary.chequeCollections,1000);
 assert.equal(report.summary.chequeReversals,1000);assert.equal(report.summary.netCollections,500);
 assert.equal(report.summary.uncollectedChequeReturnedFace,150);assert.equal(report.summary.cancelledChequeFace,100);
 assert.equal(report.byDate.find(x=>x.id==='2026-12-07').netCollections,1000);
 assert.equal(report.byDate.find(x=>x.id==='2026-12-08').netCollections,-1000);
 assert.equal(report.byItem.find(x=>x.key==='unallocated').netCollections,500);
 assert.equal(report.byItem.find(x=>x.id==='P1').netCollections,0);
 assert.equal(report.byRepresentative.find(x=>x.id==='R1').netCollections,400);
 assert.equal(report.byRepresentative.find(x=>x.key==='missing').netCollections,100);
 const canonical=summary(db,'2026-12-06','2026-12-08');
 assert.equal(report.summary.sales,canonical.sales);assert.equal(report.summary.returns,canonical.returns);assert.equal(report.summary.netCollections,canonical.collections);
});
test('face-only cheque movements stay distinct and report dates are exact',()=>{
 const db=make();const receive=salesCollectionsReport(db,{from:'2026-12-02',to:'2026-12-02'});
 assert.equal(receive.summary.chequeReceivedFace,1000);assert.equal(receive.summary.netCollections,0);
 const later=salesCollectionsReport(db,{from:'2026-12-10',to:'2026-12-10'});
 assert.equal(later.summary.directCollections,300);assert.equal(later.summary.netCollections,300);
 assert.throws(()=>salesCollectionsReport(db,{from:'2026-12-10',to:'2026-12-01'}));
 assert.throws(()=>salesCollectionsReport(db,{from:'2026-02-30',to:'2026-12-01'}));
});
test('collection actor metadata is distinct from invoice representative, names-only are explicit',()=>{
 const db=make();db.invoices.find(i=>i.id==='B').representativeName='Name only';db.receipts[0].representativeId='COLLECTOR';db.receipts[0].representativeName='Collector';
 const report=salesCollectionsReport(db,{from:'2026-12-06',to:'2026-12-06'});
 const d=report.rows.find(r=>r.documentId==='D1');
 assert.equal(d.representative.id,'R1');assert.equal(d.movementRepresentative.id,'COLLECTOR');
 assert.equal(report.byRepresentative.find(x=>x.key==='name:Name only').netCollections,100);
});
test('refuses inconsistent amounts rather than silently misreporting',()=>{
 const db=make();db.invoices[0].total++;
 assert.throws(()=>salesCollectionsReport(db,{from:'2026-12-01',to:'2026-12-08'}),/إجمالي بنود الفاتورة/);
 const db2=make();db2.cheques[0].events.push({status:'cleared',date:'2026-12-09'});
 assert.throws(()=>salesCollectionsReport(db2,{from:'2026-12-01',to:'2026-12-10'}),/تاريخ حالة شيك/);
});

test('multi-invoice receipt counted once, advance application is not cash, reversal reconciles by source',()=>{
 const db=make();
 saveInvoice(db,{id:'C',customerId:'C1',date:'2026-12-01',due:'2026-12-20',taxRate:0,lines:[{productId:'P2',qty:1,price:500}]});
 const p=postCustomerPayment(db,{id:'M1',customerId:'C1',date:'2026-12-11',method:'تحويل',amount:300,allocations:[{invoiceId:'A',amount:100},{invoiceId:'C',amount:100}],confirmAdvance:true},invoiceBalance);
 allocateCustomerAdvance(db,p.id,{id:'M2',date:'2026-12-12',allocations:[{invoiceId:'C',amount:100}]},invoiceBalance);
 reverseCustomerPayment(db,p.id,{id:'M3',date:'2026-12-13',reason:'Synthetic reversal'});
 const start=salesCollectionsReport(db,{from:'2026-12-11',to:'2026-12-11'});
 assert.equal(start.summary.receiptCount,1);assert.equal(start.summary.netCollections,300);
 assert.equal(start.byRepresentative.find(g=>g.key==='missing').netCollections,300);
 const transfer=salesCollectionsReport(db,{from:'2026-12-12',to:'2026-12-12'});
 assert.equal(transfer.summary.netCollections,0);
 const reverse=salesCollectionsReport(db,{from:'2026-12-13',to:'2026-12-13'});
 assert.equal(reverse.summary.receiptReversals,300);assert.equal(reverse.summary.netCollections,-300);
 assert.equal(salesCollectionsReport(db,{from:'2026-12-01',to:'2026-12-13'}).summary.netCollections,summary(db,'2026-12-01','2026-12-13').collections);
});

test('money in selected groups reconciles independently of overlapping invoice counts',async()=>{
 const {summarizeSalesCollectionGroups}=await import('./reports.mjs');
 const groups=[{invoiceCount:1,sales:10000,returns:2500,netCollections:0},{invoiceCount:1,sales:20000,returns:0,netCollections:0},{invoiceCount:0,sales:0,returns:0,netCollections:5000}];
 assert.deepEqual(summarizeSalesCollectionGroups(groups),{sales:30000,returns:2500,netSales:27500,netCollections:5000});
 assert.deepEqual(summarizeSalesCollectionGroups(groups.slice(0,1)),{sales:10000,returns:2500,netSales:7500,netCollections:0});
 assert.deepEqual(summarizeSalesCollectionGroups([]),{sales:0,returns:0,netSales:0,netCollections:0});
});
