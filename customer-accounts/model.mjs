// Compatibility facade: preserve the original browser/workbook contract.
// Central domain modules are pure local-state operations. The persistence
// adapter remains local until the final database phase.
export {today,money,date,empty,nextNumber,customer,invoice,saveSettings,datePlus} from './modules/core.mjs';
export {saveCustomer,saveProduct,bulkInvoiceLines} from './modules/catalog.mjs';
export {invoiceTotals,linked,saveInvoice,voidInvoice,returnedQty,addReturn} from './modules/sales.mjs';
export {addReceipt,addCheque,chequeStatus,chequeAction} from './modules/collections.mjs';
export {movements,invoiceBalance,customerBalance,daysBetween,aging,alerts,summary} from './modules/ledger.mjs';
export {assertState} from './modules/invariants.mjs';
export {postCustomerPayment,allocateCustomerAdvance,reverseCustomerPayment,customerPaymentStatus,paymentAllocationAt} from './modules/payments.mjs';
