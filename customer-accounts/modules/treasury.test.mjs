import test from 'node:test';
import assert from 'node:assert/strict';
import {empty} from './core.mjs';
import {saveCustomer,saveProduct} from './catalog.mjs';
import {saveInvoice} from './sales.mjs';
import {addReceipt,addCheque,chequeAction} from './collections.mjs';
import {assertState} from './invariants.mjs';
import {customerBalance} from './ledger.mjs';
import {createTreasuryAccount,archiveTreasuryAccount,mapTreasurySource,postTreasuryOperation,reconcileTreasuryMovement,treasuryReport,treasurySources,assertTreasuryState} from './treasury.mjs';

const day='2026-12-01',later='2026-12-03',last='2026-12-05';
function fixture(){
 const db=empty();
 db.receipts.push({id:'R-1',date:day,amount:10000,method:'نقدي'});
 db.customerPayments=[{id:'P-1',date:day,amount:25000,method:'تحويل',allocations:[{amount:10000},{amount:10000}],unapplied:5000,applications:[{id:'A-1',date:later,allocations:[{amount:5000}]}],reversed:null}];
 db.cheques.push({id:'C-1',date:day,amount:3000,due:last,events:[{date:later,status:'cleared'},{date:last,status:'returned'}]},{id:'C-2',date:day,amount:2000,due:last,events:[]},{id:'C-3',date:day,amount:1000,due:last,events:[{date:later,status:'returned'}]});
 return db;
}
const account=(db,id,kind,opening=0)=>createTreasuryAccount(db,{id,name:id,kind,openedOn:day,opening});
const source=(db,id)=>treasurySources(db).find(x=>x.id===id).sourceKey;
const map=(db,id,accountId,assignedOn=day)=>mapTreasurySource(db,{sourceKey:source(db,id),accountId,assignedOn,reason:'اختيار صريح'});
const rejected=(db,fn,pattern)=>{const before=structuredClone(db);assert.throws(fn,pattern);assert.deepEqual(db,before)};

test('old records remain unassigned; receipt header once, advance allocation not cash, cheque only cleared then returned',()=>{
 const db=fixture(),before=structuredClone(db);
 assert.equal(treasuryReport(db,day).unassigned.net,35000);
 assert.equal(treasuryReport(db,later).unassigned.net,38000);
 const report=treasuryReport(db,last);
 assert.equal(report.unassigned.net,35000);assert.equal(report.unassigned.count,4);
 assert.deepEqual(report.pendingCheques.map(x=>x.id),['C-2']);
 assert.equal(report.rows.filter(r=>r.sourceId==='P-1').length,1);
 assert.deepEqual(db,before);assert.equal(assertTreasuryState(db),db);
});
test('explicit routing and historical assignment; returns and reversal follow original accounts',()=>{
 const db=fixture();account(db,'cash','cash',2000);account(db,'bank','bank',500);
 map(db,'R-1','cash');map(db,'P-1','bank',later);map(db,'C-1','bank',later);
 assert.equal(treasuryReport(db,day).unassigned.net,25000);
 assert.equal(treasuryReport(db,later).accounts.find(a=>a.id==='bank').balance,28500);
 db.customerPayments[0].reversed={id:'REV-1',date:last};
 const report=treasuryReport(db,last);assert.equal(report.accounts.find(a=>a.id==='bank').balance,500);
 assert.equal(report.accounts.find(a=>a.id==='cash').balance,12000);
 assert.equal(report.unassigned.net,0);assert.equal(report.rows.filter(r=>r.sourceId==='P-1').length,2);
 assert.equal(report.rows.filter(r=>r.sourceId==='C-1').length,2);
});
test('mapping rejects wrong kind, pending cheque, duplicate, date before actual clearance and historical tampering',()=>{
 const db=fixture();account(db,'cash','cash');account(db,'bank','bank');
 rejected(db,()=>map(db,'R-1','bank'),/الحساب لا يطابق/);
 rejected(db,()=>map(db,'C-2','bank'),/لا توجد حركة/);
 rejected(db,()=>map(db,'C-1','bank',day),/الحساب لا يطابق/);
 map(db,'R-1','cash');rejected(db,()=>map(db,'R-1','cash'),/تم تخصيص/);
 db.receipts[0].amount=1;assert.throws(()=>assertTreasuryState(db),/المستند المالي تغير/);
});
test('manual transfer is atomic, adjustment explicit, duplicate IDs rejected and AR records unchanged',()=>{
 const db=fixture();account(db,'cash','cash',10000);account(db,'bank','bank',0);const sources=structuredClone({receipts:db.receipts,cheques:db.cheques,customerPayments:db.customerPayments});
 postTreasuryOperation(db,{id:'T-1',kind:'transfer',date:later,fromAccountId:'cash',toAccountId:'bank',amount:4000,reason:'إيداع نقدي'});
 postTreasuryOperation(db,{id:'A-1',kind:'adjustment',date:later,accountId:'bank',amount:-500,reason:'رسوم بنك'});
 const report=treasuryReport(db,later);assert.equal(report.accounts.find(a=>a.id==='cash').balance,6000);assert.equal(report.accounts.find(a=>a.id==='bank').balance,3500);
 assert.equal(report.rows.filter(r=>r.sourceId==='T-1').reduce((n,r)=>n+r.amount,0),0);
 rejected(db,()=>postTreasuryOperation(db,{id:'T-1',kind:'transfer',date:later,fromAccountId:'cash',toAccountId:'bank',amount:1,reason:'إيداع'}),/الرقم مستخدم/);
 rejected(db,()=>postTreasuryOperation(db,{id:'T-2',kind:'transfer',date:later,fromAccountId:'cash',toAccountId:'cash',amount:1,reason:'تحويل'}),/حسابين مختلفين/);
 archiveTreasuryAccount(db,'cash');assert.equal(treasuryReport(db,later).accounts.find(a=>a.id==='cash').balance,6000);
 rejected(db,()=>postTreasuryOperation(db,{id:'A-2',kind:'adjustment',date:last,accountId:'cash',amount:1,reason:'تسوية'}),/اختر حساب/);
 assert.deepEqual({receipts:db.receipts,cheques:db.cheques,customerPayments:db.customerPayments},sources);
});
test('bank reconciliation matches signed exact cents once, without new money or AR; historical report respects checked date',()=>{
 const db=fixture();account(db,'bank','bank');map(db,'P-1','bank');
 const row=treasuryReport(db,day).rows.find(r=>r.sourceId==='P-1');
 const input={id:'M-1',movementId:row.id,accountId:'bank',statementId:'S-1',statementDate:day,checkedOn:later,amount:25000,reason:'مطابقة كشف بنك'};
 rejected(db,()=>reconcileTreasuryMovement(db,{...input,amount:24999}),/لا تطابق الحركة/);
 reconcileTreasuryMovement(db,input);
 const before=treasuryReport(db,day);assert.equal(before.accounts[0].unmatchedCount,1);
 const after=treasuryReport(db,later);assert.equal(after.accounts[0].unmatchedCount,0);assert.equal(after.accounts[0].balance,25000);assert.equal(after.rows.length,before.rows.length+1);
 rejected(db,()=>reconcileTreasuryMovement(db,{...input,id:'M-2'}),/تمت مطابقته بالفعل/);
 db.customerPayments[0].reversed={id:'REV',date:last};
 const reverse=treasuryReport(db,last).rows.find(r=>r.sourceId==='P-1'&&r.type==='reversed');
 rejected(db,()=>reconcileTreasuryMovement(db,{...input,id:'M-3',movementId:reverse.id,amount:-25000,statementDate:last,checkedOn:last}),/تمت مطابقته بالفعل/);
 reconcileTreasuryMovement(db,{...input,id:'M-4',statementId:'S-2',movementId:reverse.id,amount:-25000,statementDate:last,checkedOn:last});
 assert.equal(treasuryReport(db,last).accounts[0].balance,0);
 assert.equal(treasuryReport(db,last).accounts[0].unmatchedCount,0);
});

test('actual Ledge sale, receipt, cheque clear/return entry points reconcile to customer balances without creating extra records',()=>{
 const db=empty();saveCustomer(db,{id:'SYN-C',name:'Synthetic customer',opening:0,start:day});saveProduct(db,{id:'SYN-P',name:'Synthetic item',price:5000});
 saveInvoice(db,{id:'SYN-I',customerId:'SYN-C',date:day,due:last,taxRate:0,lines:[{productId:'SYN-P',qty:10,price:5000}]});
 addReceipt(db,{id:'SYN-R',invoiceId:'SYN-I',date:day,method:'نقدي',amount:10000});
 addCheque(db,{id:'SYN-CQ',invoiceId:'SYN-I',date:day,due:last,number:'001',bank:'Synthetic bank',amount:20000});
 account(db,'cash','cash');account(db,'bank','bank');map(db,'SYN-R','cash');
 assert.equal(customerBalance(db,'SYN-C'),40000);assert.equal(treasuryReport(db,later).accounts.find(a=>a.id==='bank').balance,0);
 chequeAction(db,'SYN-CQ','cleared',later);map(db,'SYN-CQ','bank',later);assert.equal(customerBalance(db,'SYN-C'),20000);assert.equal(treasuryReport(db,later).accounts.find(a=>a.id==='bank').balance,20000);
 chequeAction(db,'SYN-CQ','returned',last);assert.equal(customerBalance(db,'SYN-C'),40000);assert.equal(treasuryReport(db,last).accounts.find(a=>a.id==='bank').balance,0);
 assert.equal(db.receipts.length,1);assert.equal(db.cheques.length,1);assertState(db);assertTreasuryState(db);
});