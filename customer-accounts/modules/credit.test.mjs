import test from 'node:test';
import assert from 'node:assert/strict';
import * as model from '../model.mjs';
import {customerAgingReconciliation,customerCreditStatus,saveInvoiceWithCreditLimit,voidInvoiceWithAdjustmentGuard,postCustomerAdjustment,reverseCustomerAdjustment,assertDocumentedAdjustments} from './credit.mjs';
const {empty,saveCustomer,saveProduct,saveInvoice,addReceipt,addCheque,chequeAction,customerBalance,invoiceBalance,assertState}=model;
const setup=(opening=0,limit=10000)=>{
 const db=empty();
 saveCustomer(db,{id:'C1',name:'Test customer',opening,limit,start:'2026-01-01'});
 saveCustomer(db,{id:'C2',name:'Other customer',opening:0,limit:0,start:'2026-01-01'});
 saveProduct(db,{id:'P',name:'Test product',price:100});
 return db;
};
const draft=(id,price,date='2026-01-10',customerId='C1')=>({id,customerId,date,due:'2026-03-01',taxRate:0,lines:[{productId:'P',qty:1,price,discountRate:0}]});
const snap=db=>JSON.stringify(db);
const changes=(db,input,opts)=>postCustomerAdjustment(db,{id:'ADJ1',customerId:'C1',date:'2026-02-01',reason:'Documented correction',evidenceRef:'E1',...input},opts);
test('credit limit exact, positive exposure, zero means unlimited, no partial mutation',()=>{
 const db=setup(2000,10000);
 const status=customerCreditStatus(db,'C1','2026-01-01');
 assert.equal(status.headroom,8000);
 saveInvoiceWithCreditLimit(db,draft('A',8000));
 const before=snap(db);
 assert.throws(()=>saveInvoiceWithCreditLimit(db,draft('B',1)),/حد الائتمان/);
 assert.equal(snap(db),before);
 assert.equal(customerCreditStatus(db,'C1','2026-01-10').balance,10000);
 saveInvoiceWithCreditLimit(db,draft('X',200000,'2026-01-10','C2'));
 assert.equal(customerCreditStatus(db,'C2','2026-01-10').configured,false);
 assert.equal(customerCreditStatus(db,'C2','2026-01-10').headroom,null);
});
test('credit limit grandfathered legacy imported debt, allowed reduction but no increase',()=>{
 const db=setup(0,1000);
 saveInvoice(db,draft('A',2000));
 assertState(db); // no retroactive validation of imported historical transactions
 assert.equal(customerCreditStatus(db,'C1','2026-02-01').overLimit,true);
 assert.throws(()=>saveInvoiceWithCreditLimit(db,draft('B',10)),/حد الائتمان/);
 saveInvoiceWithCreditLimit(db,draft('A',1500),{edit:true});
 assert.equal(invoiceBalance(db,'A'),1500);
 assert.equal(db.versions.length,1);
 const before=snap(db);
 assert.throws(()=>saveInvoiceWithCreditLimit(db,draft('A',1501),{edit:true}),/حد الائتمان/);
 assert.equal(snap(db),before);
});
test('backdated new invoice must not worsen a future/historical exposure peak',()=>{
 const db=setup(0,10000);
 saveInvoice(db,draft('A',8000,'2026-02-01'));
 addReceipt(db,{id:'R',invoiceId:'A',date:'2026-02-20',amount:8000,method:'نقدي'});
 const before=snap(db);
 // 3000 on Jan 10 would appear within limit both then and after receipt;
 // the existing February exposure would temporarily increase above the cap.
 assert.throws(()=>saveInvoiceWithCreditLimit(db,draft('B',3000,'2026-01-10')),/2026-02-01/);
 assert.equal(snap(db),before);
 saveInvoiceWithCreditLimit(db,draft('B',3000,'2026-02-20'));
 assert.equal(customerBalance(db,'C1'),3000);
});
test('customer credit headroom includes negative opening balance',()=>{
 const db=setup(-300,1000);
 assert.equal(customerCreditStatus(db,'C1','2026-02-01').headroom,1300);
 saveInvoiceWithCreditLimit(db,draft('A',1300));
 assert.equal(customerBalance(db,'C1'),1000);
});
test('documented adjustment exact linked and account-level; as-of, bucket and legacy invoice credits reconcile',()=>{
 const db=setup(500,10000);
 saveInvoice(db,draft('A',1000));
 saveInvoice(db,draft('B',200,'2026-02-10'));
 addReceipt(db,{id:'R',invoiceId:'A',date:'2026-01-20',amount:300,method:'نقدي'});
 changes(db,{credit:100,invoiceId:'A'});
 changes(db,{id:'ADJ2',evidenceRef:'E2',debit:250,date:'2026-02-05'});
 addReceipt(db,{id:'R2',invoiceId:'B',date:'2026-02-20',amount:250,method:'نقدي'});
 const old=customerAgingReconciliation(db,'C1','2026-01-25');
 assert.equal(old.openInvoices,700);assert.equal(old.opening,500);assert.equal(old.total,1200);assert.equal(old.reconciled,true);
 const now=customerAgingReconciliation(db,'C1','2026-04-01');
 assert.equal(now.openInvoices,600);assert.equal(now.invoiceCredits,50);assert.equal(now.signedInvoices,550);
 assert.equal(now.opening,500);assert.equal(now.unallocatedAdjustments,250);
 assert.equal(now.agingBuckets['31-60'],600);assert.equal(now.total,1300);
 assert.equal(now.total,customerBalance(db,'C1','2026-04-01'));assert.equal(now.difference,0);assert.equal(now.reconciled,true);
 assertDocumentedAdjustments(db);assertState(db);
 const originalOpening=db.customers[0].opening;
 assert.throws(()=>saveCustomer(db,{...db.customers[0],opening:0}),/الافتتاحي/);
 assert.equal(db.customers[0].opening,originalOpening);
});
test('adjustments reject wrong party, repeated evidence or id, closed date, excessive invoice credit, invalid cents',()=>{
 const db=setup();
 saveInvoice(db,draft('A',1000));saveInvoice(db,draft('B',1000,'2026-01-10','C2'));
 const before=snap(db);
 assert.throws(()=>changes(db,{credit:100,invoiceId:'B'}),/لا تطابق/);
 assert.throws(()=>changes(db,{credit:1001,invoiceId:'A'}),/تتجاوز/);
 assert.throws(()=>changes(db,{debit:25,credit:25}),/واحدة/);
 assert.throws(()=>changes(db,{credit:1.1}),/مبلغ/);
 assert.throws(()=>changes(db,{debit:10},{notBefore:'2026-02-02'}),/مغلقة/);
 assert.throws(()=>changes(db,{id:'A',debit:10}),/مستخدم/);
 assert.equal(snap(db),before);
 changes(db,{debit:100,invoiceId:'A'});
 const posted=snap(db);
 assert.throws(()=>changes(db,{id:'ADJ2',debit:100}),/من قبل/);
 assert.throws(()=>changes(db,{id:'ADJ1',debit:100,evidenceRef:'OTHER'}),/مستخدم/);
 assert.throws(()=>saveInvoiceWithCreditLimit(db,draft(' A ',1200),{edit:true}),/تسوية موثقة/);
 assert.throws(()=>voidInvoiceWithAdjustmentGuard(db,'A'),/تسوية موثقة/);
 assert.equal(snap(db),posted);
});
test('reversal is append-only, once, exact on as-of and canonical statement; tampering fails',()=>{
 const db=setup();
 saveInvoice(db,draft('A',1000));
 const original=changes(db,{credit:400,invoiceId:'A'});
 const frozen=JSON.stringify(original),before=customerAgingReconciliation(db,'C1','2026-02-01');
 assert.equal(before.total,600);
 reverseCustomerAdjustment(db,'ADJ1',{id:'REV1',date:'2026-02-05',reason:'Reversal evidence'});
 assert.equal(JSON.stringify(original),frozen);
 assert.equal(invoiceBalance(db,'A','2026-02-04'),600);assert.equal(invoiceBalance(db,'A','2026-02-05'),1000);
 assert.equal(customerBalance(db,'C1','2026-02-05'),1000);
 const s=snap(db);
 assert.throws(()=>reverseCustomerAdjustment(db,'ADJ1',{id:'REV2',date:'2026-02-06',reason:'Repeated'}),/غير متاحة/);
 assert.equal(snap(db),s);assertDocumentedAdjustments(db);
 const tampered=structuredClone(db);tampered.adjustments[1].debit++;
 assert.throws(()=>assertDocumentedAdjustments(tampered),/غير مطابق/);
 const renamed=structuredClone(db);renamed.adjustments[1].customerName='Different snapshot';
 assert.throws(()=>assertDocumentedAdjustments(renamed),/غير مطابق/);
});
test('pending cheque has no credit, clearance and return affected as-of; mismatched legacy sources flagged',()=>{
 const db=setup();
 saveInvoice(db,draft('A',1000));saveInvoice(db,draft('B',1000,'2026-01-10','C2'));
 addCheque(db,{id:'CH1',invoiceId:'A',number:'1',bank:'Test bank',date:'2026-01-11',due:'2026-01-12',amount:300});
 chequeAction(db,'CH1','cleared','2026-01-12');
 chequeAction(db,'CH1','returned','2026-01-13');
 assert.equal(customerAgingReconciliation(db,'C1','2026-01-11').openInvoices,1000);
 assert.equal(customerAgingReconciliation(db,'C1','2026-01-12').openInvoices,700);
 assert.equal(customerAgingReconciliation(db,'C1','2026-01-13').openInvoices,1000);
 db.adjustments.push({id:'LEGACY',customerId:'C1',date:'2026-01-20',credit:100,debit:0,reference:'B',notes:'Check legacy item'});
 const r=customerAgingReconciliation(db,'C1','2026-01-20');
 assert.equal(r.reconciled,false);assert.equal(r.total,900);assert.equal(r.unclassified,-100);assert.equal(r.unmatched[0].id,'LEGACY');
});
// The sibling optional-payments module is intentionally not imported until
// integrated. This case automatically runs when its canonical API exists.
if(typeof model.postCustomerPayment==='function'){
 test('multi-invoice payment and unapplied advance reconcile without fake aging allocations',()=>{
  const db=setup(0,0);saveInvoice(db,draft('A',1000));saveInvoice(db,draft('B',500));
  const payment=model.postCustomerPayment(db,{id:'M1',customerId:'C1',date:'2026-02-01',amount:1000,method:'نقدي',allocations:[{invoiceId:'A',amount:300},{invoiceId:'B',amount:200}],confirmAdvance:true},invoiceBalance);
  const first=customerAgingReconciliation(db,'C1','2026-02-01');
  assert.equal(first.openInvoices,1000);assert.equal(first.unallocatedPayments,-500);assert.equal(first.total,500);assert.equal(first.reconciled,true);
  model.allocateCustomerAdvance(db,payment.id,{id:'AL1',date:'2026-02-02',allocations:[{invoiceId:'A',amount:250}]},invoiceBalance);
  const later=customerAgingReconciliation(db,'C1','2026-02-02');
  assert.equal(later.openInvoices,750);assert.equal(later.unallocatedPayments,-250);assert.equal(later.total,500);assert.equal(later.reconciled,true);
  model.reverseCustomerPayment(db,payment.id,{id:'REV1',date:'2026-02-03',reason:'Synthetic reversal'});
  const end=customerAgingReconciliation(db,'C1','2026-02-03');
  assert.equal(end.openInvoices,1500);assert.equal(end.unallocatedPayments,0);assert.equal(end.total,1500);assert.equal(end.reconciled,true);
 });
}
