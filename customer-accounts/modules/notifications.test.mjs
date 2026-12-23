import test from 'node:test';
import assert from 'node:assert/strict';
import {empty,saveCustomer,saveProduct,saveInvoice,addReceipt,customerBalance} from '../model.mjs';
import {savePaymentPlan,cancelPaymentPlan} from './payment-plans.mjs';
import {workspaceAlerts} from './notifications.mjs';
test('payment promises appear in alerts without changing ledger or hiding original due reminders',()=>{
 const d=empty();saveCustomer(d,{id:'C',name:'Synthetic',start:'2026-12-01'});saveProduct(d,{id:'P',name:'Synthetic item',price:10000});
 saveInvoice(d,{id:'I',customerId:'C',date:'2026-12-01',due:'2026-12-05',taxRate:0,lines:[{productId:'P',qty:1,price:10000}]});
 savePaymentPlan(d,{id:'PL',invoiceId:'I',installments:[{id:'P1',due:'2026-12-10',amount:7000}]},{createdOn:'2026-12-02'});
 const before=JSON.stringify(d),alerts=workspaceAlerts(d,'2026-12-10',7);
 assert.equal(alerts.find(x=>x.type==='وعد تحصيل').amount,7000);assert.equal(alerts.find(x=>x.type==='وعد تحصيل').targetId,'I');
 assert.equal(alerts.find(x=>x.type==='فاتورة').amount,10000);
 assert.equal(JSON.stringify(d),before);assert.equal(customerBalance(d,'C','2026-12-10'),10000);
 addReceipt(d,{id:'R',invoiceId:'I',date:'2026-12-11',amount:7000,method:'نقدي'});
 assert.equal(workspaceAlerts(d,'2026-12-11',7).some(x=>x.type==='وعد تحصيل'),false);
 cancelPaymentPlan(d,{id:'CL',invoiceId:'I',notes:'Cancelled'},{createdOn:'2026-12-12'});
 assert.equal(workspaceAlerts(d,'2026-12-12',7).some(x=>x.type==='وعد تحصيل'),false);
});
