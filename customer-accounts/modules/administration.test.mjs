import test from 'node:test';
import assert from 'node:assert/strict';
import {empty} from './core.mjs';
import {saveCustomer,saveProduct} from './catalog.mjs';
import {saveInvoice,voidInvoice,addReturn} from './sales.mjs';
import {addReceipt,addCheque,chequeAction} from './collections.mjs';
import {summary,invoiceBalance,customerBalance} from './ledger.mjs';
import {createLocalLedgerRepository} from './local-store.mjs';
import {assertRoleAllows,assertPeriodOpen,closePeriod,closedPeriod,closedThrough,auditAction,assertAdministrationState,assertAdministrationTransition} from './administration.mjs';

const owner={id:'operator-1',role:'owner'};
const manager={id:'operator-2',role:'manager'};
const syntheticClock={now:()=> '2026-12-23T17:00:00.000Z'};
const closeInput=(through='2026-12-15',id='C1')=>({through,id,actor:manager,operationId:'audit-'+id});
const close=(db)=>closePeriod(db,closeInput(),syntheticClock);
function bill(db,id='I1',day='2026-12-01'){
 return saveInvoice(db,{id,customerId:'C',date:day,due:day,taxRate:0,notes:'Synthetic note',lines:[{productId:'P',qty:2,price:500}]});
}
function fixture(){
 const db=empty();
 saveProduct(db,{id:'P',name:'Synthetic product',price:500});
 saveCustomer(db,{id:'C',name:'Synthetic customer',opening:100,start:'2026-12-01',phone:'synthetic-contact',address:'synthetic-address',notes:'synthetic-private-note'});
 bill(db);
 addReceipt(db,{id:'R1',invoiceId:'I1',date:'2026-12-03',amount:300,method:'نقدي',notes:'synthetic-receipt-note'});
 addCheque(db,{id:'CH1',invoiceId:'I1',date:'2026-12-04',due:'2026-12-20',amount:200,number:'C0001',bank:'Synthetic bank'});
 return db;
}
test('close captures the actual canonical as-of totals and document/line history without contact data',()=>{
 const db=fixture(),x=close(db),sum=summary(db,'0001-01-01','2026-12-15');
 assert.equal(x.snapshot.basis,'recorded-projection-at-close');
 assert.equal(closedThrough(db),'2026-12-15');
 for(const k of ['sales','returns','collections','debt','credit','open','overdue','pending'])assert.equal(x.snapshot.totals[k],sum[k],k);
 assert.equal(x.snapshot.totals.netReceivable,800);
 assert.equal(x.snapshot.balances[0].balance,customerBalance(db,'C','2026-12-15'));
 assert.equal(x.snapshot.invoiceAging[0].open,invoiceBalance(db,'I1','2026-12-15'));
 assert.equal(x.snapshot.documents.invoices[0].lines[0].name,'Synthetic product');
 assert.equal(x.snapshot.movements.length,4);
 assert.doesNotMatch(JSON.stringify(x),/synthetic-contact|synthetic-address|synthetic-private-note|synthetic-receipt-note/);
 assert.equal(x.actor.authority,'local-attribution');
 assert.equal(db.administration.audit[0].source.date,'2026-12-15');
 assertAdministrationState(db);
});
test('close and audit identifiers are unique; invalid dates and roles produce no writes',()=>{
 const db=fixture();close(db);const before=structuredClone(db);
 for(const input of [closeInput('2026-12-15','C2'),closeInput('2026-12-14','C2'),closeInput('2026-12-16','C1'),closeInput('2026-12-24','C2'),{...closeInput('2026-12-16','C2'),operationId:'audit-C1'},{...closeInput('2026-12-16','C2'),actor:{id:'V',role:'viewer'}}]){
  assert.throws(()=>closePeriod(db,input,syntheticClock));assert.deepEqual(db,before);
 }
 assert.throws(()=>assertRoleAllows({id:'V',role:'viewer'},'payment.post'));
 assert.throws(()=>assertRoleAllows({id:'O',role:'operator'},'payment.reverse'));
 assert.throws(()=>assertRoleAllows({id:'V',role:'__proto__'},'read'));
 assert.throws(()=>assertRoleAllows(owner,'arbitrary.action'));
 assert.equal(assertRoleAllows(owner,'settings.update').authority,'local-attribution');
 const action={id:'a2',actor:owner,action:'settings.update',source:{kind:'setting',id:'currency',date:'2026-12-23'},private:'LEAK'};
 const result=auditAction(db,action,syntheticClock);
 assert.doesNotMatch(JSON.stringify(result),/LEAK/);
 assert.throws(()=>auditAction(db,action,syntheticClock));
 assert.throws(()=>auditAction(db,{...action,id:'a3',action:'period.close'},syntheticClock));
 assert.equal(db.administration.audit.length,2);
});
test('closed period guard rejects same-day/backdated, checks both dates for an edit and permits later posting',()=>{
 const db=fixture();close(db);
 assert.throws(()=>assertPeriodOpen(db,'2026-12-15'),/الفترة مغلقة/);
 assert.throws(()=>assertPeriodOpen(db,['2026-12-01','2026-12-16']),/الفترة مغلقة/);
 assert.throws(()=>assertPeriodOpen(db,'2026-02-30'));
 assert.equal(assertPeriodOpen(db,'2026-12-16'),true);
 const blocked=structuredClone(db);
 addReceipt(blocked,{id:'R2',invoiceId:'I1',date:'2026-12-15',amount:10,method:'نقدي'});
 assert.throws(()=>assertAdministrationTransition(db,blocked),/مغلقة/);
 const allowed=structuredClone(db);
 addReceipt(allowed,{id:'R3',invoiceId:'I1',date:'2026-12-16',amount:10,method:'نقدي'});
 assertAdministrationTransition(db,allowed);
 assert.equal(allowed.administration.closes[0].snapshot.invoiceAging[0].open,700);
});
test('future cheque lifecycle and return are permitted; snapshots and master record history stay stable',()=>{
 const before=fixture();close(before);const after=structuredClone(before);
 chequeAction(after,'CH1','cleared','2026-12-20');
 addReturn(after,{id:'RET1',invoiceId:'I1',date:'2026-12-21',lines:[{lineId:'1',qty:1}]});
 saveProduct(after,{id:'P',name:'New product label',price:900});
 saveCustomer(after,{id:'C',name:'New customer label',opening:100,start:'2026-12-01'});
 assertAdministrationTransition(before,after);
 assert.equal(after.administration.closes[0].snapshot.documents.cheques[0].events.length,0);
 assert.equal(after.administration.closes[0].snapshot.documents.invoices[0].customerName,'Synthetic customer');
 const snapshot=closedPeriod(after,'C1');
 snapshot.snapshot.documents.invoices[0].customerName='Tamper';
 assert.equal(closedPeriod(after,'C1').snapshot.documents.invoices[0].customerName,'Synthetic customer');
 closePeriod(after,closeInput('2026-12-22','C2'),syntheticClock);
 assertAdministrationTransition(before,after);
 assert.deepEqual(after.administration.closes[0],before.administration.closes[0]);
 assert.equal(after.administration.closes[1].snapshot.documents.cheques[0].events[0].status,'cleared');
});
test('canonical invoice void/edit and old document notes cannot rewrite closed history',()=>{
 const db=empty();saveProduct(db,{id:'P',name:'P',price:500});saveCustomer(db,{id:'C',name:'C',start:'2026-12-01'});bill(db);close(db);
 const voided=structuredClone(db);voidInvoice(voided,'I1');assert.throws(()=>assertAdministrationTransition(db,voided),/مغلقة/);
 const moved=structuredClone(db);saveInvoice(moved,{id:'I1',customerId:'C',date:'2026-12-18',due:'2026-12-18',taxRate:0,lines:[{productId:'P',qty:1,price:500}]},{edit:true});
 assert.throws(()=>assertAdministrationTransition(db,moved),/مغلقة/);
 const note=structuredClone(db);note.invoices[0].notes='changed';assert.throws(()=>assertAdministrationTransition(db,note),/مغلقة/);
 const opening=structuredClone(db);opening.customers[0].opening=300;assert.throws(()=>assertAdministrationTransition(db,opening),/مغلقة/);
});
test('cannot delete/replace close or audit history, or alter recorded amount',()=>{
 const db=fixture();close(db);
 for(const mutate of [
  d=>delete d.administration,
  d=>d.administration.closes[0].snapshot.totals.sales++,
  d=>d.administration.audit.splice(0,1),
  d=>{d.administration.audit[0].actor.id='another';d.administration.closes[0].actor.id='another'},
  d=>d.administration.closes[0].snapshot.documents.invoices[0].lines[0].name='changed'
 ]){
  const after=structuredClone(db);mutate(after);assert.throws(()=>assertAdministrationTransition(db,after));
 }
});
test('new optional payments, treasury and plan sources cannot be backdated but may enter an open period',()=>{
 const before=fixture();close(before);
 const payment={id:'PAY1',customerId:'C',customerName:'Synthetic customer',date:'2026-12-16',amount:10,method:'نقدي',allocations:[],unapplied:10,applications:[],reversed:null};
 const plan={id:'PLAN1',invoiceId:'I1',customerId:'C',customerName:'Synthetic customer',invoiceDate:'2026-12-01',invoiceTotal:1000,createdOn:'2026-12-16',supersedes:null,state:'planned',baselineOutstanding:700,installments:[{id:'P1',due:'2026-12-20',amount:700}]};
 const t={accounts:[{id:'A',name:'Cash',kind:'cash',openedOn:'2026-12-16',opening:0,active:true}],sourceLinks:[],operations:[],reconciliations:[]};
 const later=structuredClone(before);later.customerPayments=[payment];later.treasury=t;later.paymentPlans=[plan];
 assertAdministrationTransition(before,later);
 const badPayment=structuredClone(later);badPayment.customerPayments[0].date='2026-12-15';assert.throws(()=>assertAdministrationTransition(before,badPayment),/مغلقة/);
 const badPlan=structuredClone(later);badPlan.paymentPlans[0].createdOn='2026-12-15';assert.throws(()=>assertAdministrationTransition(before,badPlan),/مغلقة/);
 const badTreasury=structuredClone(later);badTreasury.treasury.accounts[0].openedOn='2026-12-15';assert.throws(()=>assertAdministrationTransition(before,badTreasury),/مغلقة/);
});
test('local repository boundary rejects backdated canonical write before storage; later write commits only once',async()=>{
 const initial=fixture();close(initial);
 let raw=JSON.stringify(initial),writes=0;
 const repository=createLocalLedgerRepository({storage:{getItem:()=>raw,setItem:(_,v)=>{raw=v;writes++}},locks:{request:async(_,fn)=>fn()}});
 const write=day=>repository.transact(repository.read().revision,draft=>{
  const before=structuredClone(draft);
  addReceipt(draft,{id:'NEXT',invoiceId:'I1',date:day,amount:20,method:'نقدي'});
  assertAdministrationTransition(before,draft);
 });
 await assert.rejects(write('2026-12-15'),/مغلقة/);assert.equal(writes,0);
 await write('2026-12-16');assert.equal(writes,1);
 assert.equal(repository.read().receipts.length,2);
 await assert.rejects(write('2026-12-16'));assert.equal(writes,1);
});
test('old local schema without administration remains unchanged, and a later zero-opening customer is harmless',()=>{
 const db=fixture(),copy=structuredClone(db);assertAdministrationState(db);assertAdministrationTransition(copy,db);assert.deepEqual(db,copy);
 close(db);
 const next=structuredClone(db);saveCustomer(next,{id:'NEW',name:'New',start:'2026-12-01',opening:0});
 assertAdministrationTransition(db,next);
 assert.equal(closedPeriod(next,'C1').snapshot.balances.length,1);
});
