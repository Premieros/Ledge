import test from 'node:test';
import assert from 'node:assert/strict';
import {empty,saveCustomer,saveProduct,saveInvoice,voidInvoice,addReceipt,addCheque,chequeAction,addReturn,invoiceBalance,movements,assertState} from '../model.mjs';
import {savePaymentPlan,cancelPaymentPlan,paymentPlanForInvoice,paymentPlansReport,assertPaymentPlans} from './payment-plans.mjs';

const make=()=>{
 const db=empty();
 saveCustomer(db,{id:'C1',name:'Customer snapshot',start:'2026-01-01'});
 saveProduct(db,{id:'P1',name:'Item',price:1000});
 saveInvoice(db,{id:'INV1',customerId:'C1',date:'2026-12-01',due:'2026-12-15',taxRate:0,lines:[{productId:'P1',qty:10,price:1000}]});
 return db;
};
const schedule=[{id:'2',due:'2026-12-10',amount:3000},{id:'1',due:'2026-12-05',amount:4000}];
const create=(db)=>savePaymentPlan(db,{id:'PLAN1',invoiceId:'INV1',installments:schedule,notes:'Promised'},{createdOn:'2026-12-02'});
const planAt=(db,asOf)=>paymentPlanForInvoice(db,'INV1',{asOf});
test('legacy state optional field; save only adds immutable administrative plan, never ledger movements',()=>{
 const db=make(),before=structuredClone(db),ledger=movements(db,null);
 assert.deepEqual(paymentPlansReport(db,{asOf:'2026-12-02'}).plans,[]);
 assert.equal(planAt(db,'2026-12-02'),null);
 const p=create(db);
 assert.deepEqual(p.installments.map(s=>s.id),['1','2']);
 assert.deepEqual(movements(db,null),ledger);
 const {paymentPlans,...rest}=db;assert.deepEqual(rest,before);
 assertState(db);assertPaymentPlans(db);
 p.installments[0].amount=1;
 assert.equal(db.paymentPlans[0].installments[0].amount,4000);
 assert.equal(invoiceBalance(db,'INV1','2026-12-02'),10000);
});
test('partial payment reduces earliest promised installment and overdue/due today is exact',()=>{
 const db=make();create(db);
 addReceipt(db,{id:'D1',invoiceId:'INV1',date:'2026-12-04',amount:2500,method:'cash'});
 let p=planAt(db,'2026-12-05');
 assert.equal(p.status,'due');assert.equal(p.invoiceOutstanding,7500);
 assert.equal(p.plannedOutstanding,4500);assert.equal(p.unplannedOutstanding,3000);
 assert.equal(p.dueTodayOutstanding,1500);assert.equal(p.overdueOutstanding,0);
 assert.deepEqual(p.installments.map(x=>[x.status,x.progress,x.covered,x.remaining]),[['due','partial',2500,1500],['upcoming','uncovered',0,3000]]);
 p=planAt(db,'2026-12-06');assert.equal(p.overdueOutstanding,1500);
 addReceipt(db,{id:'D2',invoiceId:'INV1',date:'2026-12-07',amount:2000,method:'card'});
 p=planAt(db,'2026-12-08');
 assert.deepEqual(p.installments.map(x=>[x.covered,x.remaining]),[[4000,0],[500,2500]]);
 assert.equal(p.overdueOutstanding,0);
 assert.equal(planAt(db,'2026-12-10').dueTodayOutstanding,2500);
 assert.equal(planAt(db,'2026-12-11').overdueOutstanding,2500);
});
test('cheque settlement and reversal change projection once; cheque receipt/return without clearing do not',()=>{
 const db=make();create(db);
 addCheque(db,{id:'CH1',invoiceId:'INV1',date:'2026-12-03',due:'2026-12-05',amount:4000,number:'01',bank:'B'});
 chequeAction(db,'CH1','cleared','2026-12-05');
 chequeAction(db,'CH1','returned','2026-12-08');
 addCheque(db,{id:'CH2',invoiceId:'INV1',date:'2026-12-03',due:'2026-12-05',amount:1000,number:'02',bank:'B'});
 chequeAction(db,'CH2','returned','2026-12-06');
 assert.equal(planAt(db,'2026-12-04').plannedOutstanding,7000);
 assert.equal(planAt(db,'2026-12-05').plannedOutstanding,3000);
 assert.equal(planAt(db,'2026-12-06').plannedOutstanding,3000);
 const p=planAt(db,'2026-12-08');assert.equal(p.plannedOutstanding,7000);assert.equal(p.overdueOutstanding,4000);
 assert.equal(paymentPlansReport(db,{asOf:'2026-12-08'}).summary.overdueOutstanding,4000);
});
test('pre-plan receipt baseline and reversal later preserve unplanned outstanding; returns cover balance',()=>{
 const db=make();
 addCheque(db,{id:'CH0',invoiceId:'INV1',date:'2026-12-01',due:'2026-12-01',amount:3000,number:'03',bank:'B'});chequeAction(db,'CH0','cleared','2026-12-01');
 create(db);assert.equal(planAt(db,'2026-12-02').unplannedOutstanding,0);
 chequeAction(db,'CH0','returned','2026-12-03');
 assert.equal(planAt(db,'2026-12-04').unplannedOutstanding,3000);
 addReturn(db,{id:'RET1',invoiceId:'INV1',date:'2026-12-04',lines:[{lineId:'1',qty:5}]});
 const p=planAt(db,'2026-12-05');
 assert.equal(p.invoiceOutstanding,5000);assert.equal(p.plannedOutstanding,5000);
 assert.equal(p.unplannedOutstanding,0);assert.equal(p.installments[0].covered,2000);
 addReceipt(db,{id:'FULL',invoiceId:'INV1',date:'2026-12-06',amount:5000,method:'cash'});
 assert.equal(planAt(db,'2026-12-06').status,'settled');
});
test('reschedule, cancellation and as-of historical revisions are append-only',()=>{
 const db=make();create(db);
 const original=structuredClone(db.paymentPlans[0]);
 addReceipt(db,{id:'D1',invoiceId:'INV1',date:'2026-12-04',amount:1000,method:'cash'});
 savePaymentPlan(db,{id:'PLAN2',invoiceId:'INV1',installments:[{id:'P',due:'2026-12-12',amount:9000}]},{createdOn:'2026-12-07'});
 assert.deepEqual(db.paymentPlans[0],original);
 assert.equal(planAt(db,'2026-12-06').id,'PLAN1');
 assert.equal(planAt(db,'2026-12-07').id,'PLAN2');
 assert.equal(planAt(db,'2026-12-07').plannedOutstanding,9000);
 cancelPaymentPlan(db,{id:'PLAN3',invoiceId:'INV1'},{createdOn:'2026-12-08'});
 assert.equal(planAt(db,'2026-12-07').status,'upcoming');
 assert.equal(planAt(db,'2026-12-08').status,'cancelled');
 assert.equal(planAt(db,'2026-12-08').history.length,3);
 assert.equal(invoiceBalance(db,'INV1','2026-12-08'),9000);
 assert.equal(db.receipts.length,1);
 assert.throws(()=>cancelPaymentPlan(db,{id:'X',invoiceId:'INV1'},{createdOn:'2026-12-09'}));
});
test('reject bad cents/dates, overschedules, repeated identifiers and backdated revisions without mutation',()=>{
 const db=make(),before=JSON.stringify(db);
 for(const installments of [[{id:'A',due:'2026-12-01',amount:1}],[{id:'A',due:'2026-02-30',amount:1}],[{id:'A',due:'2026-12-05',amount:1.5}],[{id:'A',due:'2026-12-05',amount:0}],[{id:'A',due:'2026-12-05',amount:10001}],[{id:'A',due:'2026-12-05',amount:1},{id:'A',due:'2026-12-06',amount:2}]]){
  assert.throws(()=>savePaymentPlan(db,{id:'BAD',invoiceId:'INV1',installments},{createdOn:'2026-12-02'}));
  assert.equal(JSON.stringify(db),before);
 }
 create(db);const after=JSON.stringify(db);
 assert.throws(()=>create(db),/معرف الخطة مستخدم/);
 assert.throws(()=>savePaymentPlan(db,{id:'OLD',invoiceId:'INV1',installments:schedule},{createdOn:'2026-12-01'}));
 assert.equal(JSON.stringify(db),after);
 assert.throws(()=>planAt(db,'2026-12-99'));
});
test('void or deleted invoice cannot receive a plan, existing plan history retained and report flags unavailable',()=>{
 const db=make();create(db);const prior=structuredClone(db.paymentPlans);
 voidInvoice(db,'INV1');
 assert.equal(planAt(db,'2026-12-06').status,'invoice-unavailable');
 assert.equal(planAt(db,'2026-12-06').invoiceOutstanding,null);
 assert.equal(paymentPlansReport(db,{asOf:'2026-12-06'}).summary.unavailableCount,1);
 assert.throws(()=>savePaymentPlan(db,{id:'NEW',invoiceId:'INV1',installments:schedule},{createdOn:'2026-12-03'}),/فاتورة/);
 db.invoices=[];assert.equal(planAt(db,'2026-12-06').status,'invoice-unavailable');
 assert.deepEqual(db.paymentPlans,prior);
 assert.throws(()=>savePaymentPlan(db,{id:'NEW',invoiceId:'INV1',installments:schedule},{createdOn:'2026-12-03'}));
});
test('changed invoice is flagged rather than silently applying stale schedule, and corrupted history rejected',()=>{
 const db=make();create(db);
 saveInvoice(db,{id:'INV1',customerId:'C1',date:'2026-12-01',due:'2026-12-15',taxRate:0,lines:[{productId:'P1',qty:8,price:1000}]},{edit:true});
 assert.equal(planAt(db,'2026-12-05').status,'invoice-changed');
 savePaymentPlan(db,{id:'NEXT',invoiceId:'INV1',installments:[{id:'1',due:'2026-12-09',amount:8000}]},{createdOn:'2026-12-06'});
 assert.equal(planAt(db,'2026-12-06').invoiceOutstanding,8000);
 db.paymentPlans[1].supersedes='forged';assert.throws(()=>assertPaymentPlans(db),/تسلسل/);
});
