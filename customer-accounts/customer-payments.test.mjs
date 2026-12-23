import test from 'node:test';
import assert from 'node:assert/strict';
import {empty,money,saveCustomer,saveProduct,saveInvoice,voidInvoice,addReceipt,
  invoiceBalance,customerBalance,summary,assertState,nextNumber,
  postCustomerPayment,allocateCustomerAdvance,reverseCustomerPayment,paymentAllocationAt} from './model.mjs';
const d='2026-12-01',d2='2026-12-02',d3='2026-12-03',d4='2026-12-04';
function fixture(){
 const db=empty();saveCustomer(db,{id:'C',name:'Customer',start:d,active:true});
 saveCustomer(db,{id:'OTHER',name:'Other',start:d,active:true});
 saveProduct(db,{id:'P',name:'Product',price:money(100),active:true});
 for(const id of ['INV-1','INV-2'])saveInvoice(db,{id,customerId:'C',date:d,due:d4,taxRate:0,lines:[{productId:'P',qty:1,price:money(100)}]});
 saveInvoice(db,{id:'INV-OTHER',customerId:'OTHER',date:d,due:d4,taxRate:0,lines:[{productId:'P',qty:1,price:money(100)}]});
 return db;
}
const amount=money;
test('one receipt, multi-invoice slices and unapplied advance reconcile exactly as of each date',()=>{
 const db=fixture();
 const p=postCustomerPayment(db,{id:'REC-001',customerId:'C',date:d2,amount:amount(120),method:'نقدي',confirmAdvance:true,
  allocations:[{invoiceId:'INV-1',amount:amount(70)},{invoiceId:'INV-2',amount:amount(40)}]},invoiceBalance);
 assert.equal(p.unapplied,amount(10));assert.equal(db.receipts.length,0);
 assert.equal(customerBalance(db,'C',d2),amount(80));
 assert.equal(invoiceBalance(db,'INV-1',d2),amount(30));assert.equal(invoiceBalance(db,'INV-2',d2),amount(60));
 assert.equal(summary(db,d,d2).collections,amount(120));
 allocateCustomerAdvance(db,p.id,{id:'APP-001',date:d3,allocations:[{invoiceId:'INV-1',amount:amount(10)}]},invoiceBalance);
 assert.equal(customerBalance(db,'C',d3),amount(80));assert.equal(invoiceBalance(db,'INV-1',d3),amount(20));
 assert.equal(invoiceBalance(db,'INV-1',d2),amount(30));assert.equal(summary(db,d3,d3).collections,0);
 assert.equal(paymentAllocationAt(p,d3).unapplied,0);
 const snapshot=JSON.stringify(db);
 assert.deepEqual(assertState(JSON.parse(snapshot)),db);
 reverseCustomerPayment(db,p.id,{id:'REV-001',date:d4,reason:'documented refund'});
 assert.equal(customerBalance(db,'C',d4),amount(200));
 assert.equal(invoiceBalance(db,'INV-1',d4),amount(100));assert.equal(invoiceBalance(db,'INV-2',d4),amount(100));
 assert.equal(summary(db,d,d4).collections,0);assert.equal(summary(db,d4,d4).collections,-amount(120));
 assert.equal(customerBalance(db,'C',d3),amount(80));
 assert.throws(()=>reverseCustomerPayment(db,p.id,{id:'REV-002',date:d4,reason:'repeat'}));
 assert.equal(nextNumber(db,'REC'),'REC-002');assertState(db);
});
test('fails closed before mutations on over-allocation, wrong parties, duplicate and unapplied credit without approval',()=>{
 const db=fixture();addReceipt(db,{id:'R0',invoiceId:'INV-1',amount:amount(20),method:'نقدي',date:d3});
 const before=structuredClone(db);
 const base={id:'REC-001',customerId:'C',date:d2,amount:amount(90),method:'نقدي'};
 for(const input of [
   {...base,allocations:[{invoiceId:'INV-1',amount:amount(90)}]},
   {...base,allocations:[{invoiceId:'INV-OTHER',amount:amount(90)}]},
   {...base,allocations:[{invoiceId:'INV-1',amount:amount(20)},{invoiceId:'INV-1',amount:amount(30)}],confirmAdvance:true},
   {...base,allocations:[{invoiceId:'INV-2',amount:amount(60)}]},
   {...base,allocations:[],confirmAdvance:false},
 ]){assert.throws(()=>postCustomerPayment(db,input,invoiceBalance));assert.deepEqual(db,before)}
 const p=postCustomerPayment(db,{...base,amount:amount(80),allocations:[{invoiceId:'INV-1',amount:amount(80)}]},invoiceBalance);
 assert.equal(p.unapplied,0);assert.equal(invoiceBalance(db,'INV-1',d3),0);
 const posted=structuredClone(db);
 assert.throws(()=>postCustomerPayment(db,{...base,confirmAdvance:true,allocations:[]},invoiceBalance));
 assert.deepEqual(db,posted);
 assert.throws(()=>voidInvoice(db,'INV-1'));
 assert.throws(()=>saveCustomer(db,{id:'C',name:'Customer',opening:1,start:d}));
});
test('legacy workbook records remain valid, new reversal and allocation snapshots reject tampering',()=>{
 const db=fixture();assertState(db);assert.equal(db.customerPayments,undefined);
 const p=postCustomerPayment(db,{id:'REC-001',customerId:'C',date:d2,amount:amount(30),method:'تحويل',confirmAdvance:true,allocations:[]},invoiceBalance);
 allocateCustomerAdvance(db,p.id,{id:'APP-1',date:d3,allocations:[{invoiceId:'INV-2',amount:amount(15)}]},invoiceBalance);
 assert.throws(()=>allocateCustomerAdvance(db,p.id,{id:'APP-2',date:d3,allocations:[{invoiceId:'INV-2',amount:amount(16)}]},invoiceBalance));
 reverseCustomerPayment(db,p.id,{id:'REV-1',date:d4,reason:'documented'});
 const bad=structuredClone(db);bad.customerPayments[0].reversed.unapplied++;
 assert.throws(()=>assertState(bad));assertState(db);
});
