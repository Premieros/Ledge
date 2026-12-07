import {partyList,partyTitle,supplierBalance} from './parties.mjs';

export function partyPage(db,ui){
 const {e,money,title,table,empty,field,select,btn,link,when}=ui;
 const directory=kind=>partyList(db,kind);
 const customerRows=directory('customer').map(p=>[
  e(p.id),e(p.name),e(p.contact||'—'),link('Customer history','customer-history?account='+encodeURIComponent(p.id))
 ]);
 const bills=db.supplierBills||[], invoiced=new Set(bills.map(b=>b.poId));
 const supplierRows=directory('supplier').map(p=>{
  const sums=new Map();
  for(const b of bills.filter(b=>b.supplierId===p.id))sums.set(b.currency,(sums.get(b.currency)||0)+supplierBalance(b));
  return [e(p.id),e(p.name),e(p.contact||'—'),sums.size?[...sums].map(([c,v])=>e(money(v,false,c))).join('<br>'):'—'];
 });
 const block=(heading,body)=>'<section class="surface panelpad party-block"><h2>'+e(heading)+'</h2>'+body+'</section>';
 const grid=(headers,rows,label)=>table(headers,rows.map(row=>'<tr>'+row.map(val=>'<td>'+val+'</td>').join('')+'</tr>').join('')||empty('No entries yet.',headers.length),label);
 const qualified=(db.purchase||[]).filter(p=>p.status==='Received'&&p.supplierId&&p.currency&&!invoiced.has(p.id));
 const open=bills.filter(b=>supplierBalance(b)>0);
 const form=(id,inner,label)=>'<form class="form" id="'+id+'">'+inner+'<div class="wide"><button class="btn primary">'+label+'</button></div></form>';
 const amount=()=>field('amount','Amount','text','','required inputmode="decimal" maxlength="14"');
 const reference=()=>field('reference','Document reference','text','','required maxlength="100"');
 return title('Finance','Customer and supplier accounts','Records are stored in this browser. Supplier payments here do not change the register drawer.')+
 block('New account',form('party-create',select('kind','Account type',[['customer','Customer'],['supplier','Supplier']],'customer')+
  field('name','Account name','text','','required maxlength="80"')+field('contact','Contact or label','text','','maxlength="80"'),'Create account'))+
 block('Customer accounts',grid(['Account code','Customer','Contact or label','History'],customerRows,'Customer accounts'))+
 block('Supplier accounts',grid(['Account code','Supplier','Contact or label','Outstanding'],supplierRows,'Supplier accounts'))+
 block('Supplier invoice',qualified.length?form('supplier-bill',select('purchase','Received purchase order',qualified.map(p=>[p.id,'PO-'+p.id+' · '+p.supplier+' · '+p.currency]))+reference()+amount(),'Record supplier invoice'):'<p>Link a new purchase order to a supplier account and receive it before recording its invoice.</p>')+
 block('Supplier payment',open.length?form('supplier-pay',select('purchase','Supplier invoice',open.map(b=>[b.poId,b.reference+' · '+(directory('supplier').find(p=>p.id===b.supplierId)?.name||b.supplierId)+' · '+money(supplierBalance(b),false,b.currency)]))+reference()+amount(),'Record supplier payment'):'<p>No outstanding invoices.</p>')+
 block('Supplier invoice history',grid(['Purchase order','Supplier invoice','Billed','Outstanding','Payments'],bills.map(b=>[
  btn('PO-'+b.poId,'po','','',b.poId),e(b.reference),e(money(b.amount,false,b.currency)),e(money(supplierBalance(b),false,b.currency)),
  b.payments.map(p=>'<span>'+e(p.reference)+' · '+e(money(p.amount,false,b.currency))+' · '+e(when(p.at))+'</span>').join('<br>')||'—'
 ]),'Supplier invoice history'));
}
