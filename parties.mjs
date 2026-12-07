const clean=(x,max)=>String(x??'').trim().slice(0,max+1);
export const partyList=(db,kind)=>(db.parties||[]).filter(p=>p.kind===kind);
export const findParty=(db,kind,id)=>partyList(db,kind).find(p=>p.id===id);
export const partyTitle=p=>p.name+' · '+[p.contact,p.id].filter(Boolean).join(' · ');
export function addParty(db,{kind,name,contact}){
 name=clean(name,80);contact=clean(contact,80);
 if(!['customer','supplier'].includes(kind)||!name||name.length>80||contact.length>80)throw Error('Enter a valid account name and contact.');
 const seq=(db.partySequence??0)+1;
 if(!Number.isSafeInteger(seq)||seq<1)throw Error('Unable to assign an account code.');
 const party={id:(kind==='customer'?'C-':'S-')+String(seq).padStart(4,'0'),kind,name,contact};
 (db.parties??=[]).push(party);db.partySequence=seq;
 return party;
}
export function moneyInput(raw){
 const value=String(raw??'').trim().replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)%16)).replace('٫','.');
 if(!/^\d{1,9}(\.\d{1,2})?$/.test(value))throw Error('Enter a valid monetary amount.');
 const [whole,fraction='']=value.split('.');
 const cents=Number(whole)*100+Number(fraction.padEnd(2,'0'));
 if(cents<1)throw Error('Enter a valid monetary amount.');
 return cents;
}
const notes=x=>{
 const note=clean(x,100);
 if(!note||note.length>100)throw Error('Enter a valid document reference.');
 return note;
};
const equivalent=(a,b)=>a.normalize('NFKC').toLowerCase()===b.normalize('NFKC').toLowerCase();
export const supplierBalance=b=>b.amount-b.payments.reduce((a,p)=>a+p.amount,0);
export function addSupplierBill(db,{poId,reference,amount},now=Date.now()){
 const po=(db.purchase||[]).find(p=>p.id===poId);
 if(po?.status!=='Received'||!findParty(db,'supplier',po.supplierId)||!['USD','EGP','EUR','GBP','SAR','AED'].includes(po.currency))throw Error('Choose a received purchase order linked to a supplier account.');
 const ref=notes(reference),cents=moneyInput(amount),bills=db.supplierBills||[];
 if(bills.some(b=>b.poId===poId||b.supplierId===po.supplierId&&equivalent(b.reference,ref)))throw Error('This purchase order or supplier invoice is already recorded.');
 const bill={poId,supplierId:po.supplierId,reference:ref,currency:po.currency,amount:cents,at:now,payments:[]};
 (db.supplierBills??=[]).push(bill);return bill;
}
export function paySupplierBill(db,{poId,reference,amount},now=Date.now()){
 const b=(db.supplierBills||[]).find(x=>x.poId===poId);
 if(!b)throw Error('Choose an existing supplier invoice.');
 const ref=notes(reference),cents=moneyInput(amount);
 if(b.payments.some(p=>equivalent(p.reference,ref)))throw Error('This payment reference is already recorded.');
 if(cents>supplierBalance(b))throw Error('Payment exceeds the supplier balance.');
 b.payments.push({reference:ref,amount:cents,at:now});
 return b;
}
