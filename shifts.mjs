import {withMaterialSale,withMaterialRefund} from './materials.mjs';
import {businessDay} from './daily.mjs';
import {refund} from './model.mjs';
import {settleTicket} from './restaurant.mjs';
const assertAmount=(amount,positive=false)=>{if(!Number.isSafeInteger(amount)||amount<(positive?1:0))throw Error('Enter a valid monetary amount.');};
export function activeShift(db){return (db.shifts||[]).find(s=>s.closedAt==null)||null}
function requireShift(db){const shift=activeShift(db);if(!shift)throw Error('Open a shift before recording payments or cash movements.');return shift}
export function openShift(db,{float,operator},now=Date.now()){
 assertAmount(float);const clean=String(operator||'').trim();if(!clean||clean.length>60)throw Error('Enter the cashier name (up to 60 characters).');
 if(activeShift(db))throw Error('A cashier shift is already open.');
 const businessDate=businessDay(now);
 if(db.dailyClosings?.[businessDate])throw Error('This business day has been closed. A new shift can start on the next business day.');
 const list=db.shifts??=[],id=(list[0]?.id??0)+1;
 const shift={id,businessDate,operator:clean,currency:db.settings.currency,openedAt:now,float,closedAt:null,movements:[],snapshot:null};
 list.unshift(shift);return shift;
}
export function addCashMovement(db,{direction,amount,reason},now=Date.now()){
 const shift=requireShift(db);assertAmount(amount,true);
 const note=String(reason||'').trim();
 if(!note||note.length>120||!['in','out'].includes(direction))throw Error('Choose a cash movement type and enter a reason.');
 if(direction==='out'&&shiftReport(db,shift.id).expectedCash<amount)throw Error('The cash payout exceeds expected cash in the drawer.');
 shift.movements.push({direction,amount,reason:note,at:now});return shift;
}
export function settleInShift(db,ticket,key,parts){
 const shift=requireShift(db);
 if(db.settings.currency!==shift.currency)throw Error('The currency has changed. Close this shift before settling a sale.');
 const order=withMaterialSale(db,ticket,()=>settleTicket(db,ticket,key,parts));order.shiftId=shift.id;order.currency=shift.currency;return order;
}
export function refundInShift(db,id,now=Date.now()){
 const shift=requireShift(db), order=db.orders.find(o=>o.id===id);
 if(order?.currency&&order.currency!==shift.currency)throw Error('Refund currency must match the current shift.');
 const result=withMaterialRefund(db,order,()=>refund(db,id,now));result.refundShiftId=shift.id;return result;
}
export function shiftReport(db,id){
 const shift=(db.shifts||[]).find(s=>s.id===id);if(!shift)throw Error('Shift not found.');
 if(shift.snapshot)return structuredClone(shift.snapshot);
 const orders=db.orders.filter(o=>o.shiftId===id),refunds=db.orders.filter(o=>o.refundShiftId===id),kinds=['Cash','Card'];
 const byMethod=(list,method)=>list.reduce((n,o)=>n+(o.payments||[{method:o.payment,amount:o.total}]).filter(p=>p.method===method).reduce((m,p)=>m+p.amount,0),0);
 const cash=byMethod(orders,'Cash'),card=byMethod(orders,'Card'),refCash=byMethod(refunds,'Cash'),refCard=byMethod(refunds,'Card');
 const paidIn=shift.movements.filter(x=>x.direction==='in').reduce((n,x)=>n+x.amount,0),paidOut=shift.movements.filter(x=>x.direction==='out').reduce((n,x)=>n+x.amount,0);
 const channels={};for(const o of orders){const key=o.service||o.channel;channels[key]=(channels[key]||0)+o.total}
 return {shiftId:id,operator:shift.operator,currency:shift.currency,openedAt:shift.openedAt,closedAt:null,float:shift.float,orders:orders.length,refundCount:refunds.length,cash,card,refCash,refCard,paidIn,paidOut,net:cash+card-refCash-refCard,expectedCash:shift.float+cash-refCash+paidIn-paidOut,counted:null,variance:null,channels,movements:structuredClone(shift.movements)};
}
export function closeShift(db,{counted,note},now=Date.now()){
 const shift=requireShift(db);assertAmount(counted);
 const clean=String(note||'').trim();if(clean.length>120)throw Error('The closing note is too long.');
 const report=shiftReport(db,shift.id),variance=counted-report.expectedCash;
 if(variance!==0&&!clean)throw Error('Enter a note explaining the cash difference.');
 if(Object.keys(db.restaurant.drafts||{}).length)throw Error('Close the open restaurant tickets before closing the shift.');
 shift.closedAt=now;shift.snapshot={...report,closedAt:now,counted,variance,note:clean};
 return structuredClone(shift.snapshot);
}
