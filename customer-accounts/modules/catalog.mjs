import {normalizeCustomerProfile} from './customer-sales.mjs';
import {text,cents,customer,date,today,fail} from './core.mjs';
export function saveCustomer(db,input){
 const id=text(input.id,'كود العميل');const old=customer(db,id);
 const row={id,name:text(input.name,'اسم العميل'),phone:String(input.phone||''),address:String(input.address||''),limit:cents(input.limit||0),opening:cents(input.opening||0),start:date(input.start||today()),channel:String(input.channel||''),group:String(input.group||''),group2:String(input.group2||''),active:input.active!==false,notes:String(input.notes||'')};
 if(input.customerType!==undefined||input.representatives!==undefined||old?.customerType!==undefined){Object.assign(row,normalizeCustomerProfile(input,old));}
 if(old&&(old.opening!==row.opening||old.start!==row.start)&&[...db.invoices,...db.receipts,...db.cheques,...db.adjustments,...(db.customerPayments||[])].some(x=>x.customerId===id))fail('لا يمكن تعديل الرصيد الافتتاحي أو تاريخه بعد وجود حركات');
 if(old)Object.assign(old,row);else db.customers.push(row);return row;
}
export function saveProduct(db,input){
 const id=text(input.id,'باركود');let old=db.products.find(x=>x.id===id);
 const row={id,name:text(input.name,'اسم الصنف'),price:cents(input.price),active:input.active!==false};if(row.price<0)fail('السعر غير صالح');
 if(old)Object.assign(old,row);else db.products.push(row);return row;
}
/** Parse Excel-style pasted rows atomically; no product or draft is mutated until every row validates. */
export function bulkInvoiceLines(products,current,codeText,quantityText='',discountRate=0){
 const normalize=s=>String(s??'').replace(/\r\n?/g,'\n');
 const lines=s=>{const rows=normalize(s).split('\n');while(rows.length&&!rows.at(-1).trim())rows.pop();return rows};
 const codes=lines(codeText),separate=lines(quantityText);
 if(!codes.length)fail('الصق أكواد الأصناف أولًا');
 if(codes.length>1000||normalize(codeText).length>100000||normalize(quantityText).length>30000)fail('الحد الأقصى 1,000 سطر لكل دفعة');
 if(separate.length&&separate.length!==codes.length)fail('عدد الكميات ('+separate.length+') لا يطابق عدد الأكواد ('+codes.length+')');
 const byCode=new Map(products.filter(p=>p.active).map(p=>[p.id,p])),grouped=new Map(),errors=[];
 for(let i=0;i<codes.length;i++){
  const raw=codes[i];
  const row=raw.includes('\t')?raw.split('\t').map(s=>s.trim()):raw.trim().split(/ +/);
  const code=row[0],provided=separate.length?separate[i].trim():row[1]??'1';
  if(!code||row.length>2||(separate.length&&row.length>1)){errors.push('سطر '+(i+1)+': استخدم كودًا واحدًا وكمية واحدة فقط');continue}
  const prod=byCode.get(code);
  if(!prod){errors.push('سطر '+(i+1)+': الكود '+code+' غير موجود أو غير نشط');continue}
  const normalized=provided.replace(/,/g,'');
  if(!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,4})?$/.test(provided)||!Number.isFinite(Number(normalized))||Number(normalized)<=0||Number(normalized)>1e8){
   errors.push('سطر '+(i+1)+': كمية غير صالحة للكود '+code);continue;
  }
  const units=Math.round(Number(normalized)*10000);
  const existing=grouped.get(code)||{prod,units:0};existing.units+=units;grouped.set(code,existing);
 }
 if(errors.length)fail(errors.slice(0,10).join('\n')+(errors.length>10?'\nو'+(errors.length-10)+' أخطاء أخرى':''));
 const result=structuredClone(current);
 for(const [code,{prod,units}] of grouped){
  const matches=result.filter(l=>l.productId===code);
  if(matches.length>1)fail('الكود '+code+' موجود في أكثر من بند؛ راجع البنود قبل الإضافة');
  const l=matches[0],prior=Number(l?.qty||0)*10000;
  if(!Number.isFinite(prior)||Math.abs(prior-Math.round(prior))>0.00001)fail('كمية البند الحالي للكود '+code+' تحتاج مراجعة');
  const quantity=(Math.round(prior)+units)/10000;
  if(!Number.isFinite(quantity)||quantity<=0||quantity>1e8)fail('إجمالي كمية الكود '+code+' أكبر من المسموح');
  if(l)l.qty=quantity;
  else result.push({productId:code,name:prod.name,price:prod.price,qty:quantity,discountRate});
 }
 return {lines:result,count:grouped.size,rows:codes.length};
}
