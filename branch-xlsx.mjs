// Read-only, local Excel import. Reads cached cell values, never runs workbook formulas or links.
const local=(el,n)=>Array.from(el.getElementsByTagNameNS('*',n));
const one=(el,n)=>local(el,n)[0];
const clean=x=>String(x??'').trim();
const amount=x=>typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<1e10?x:null;
function zip(bytes){
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),files=new Map();
 const u=(p,n)=>n===2?v.getUint16(p,true):v.getUint32(p,true);
 let end=bytes.length-22;
 while(end>=Math.max(0,bytes.length-65557)&&u(end,4)!==0x06054b50)end--;
 if(end<Math.max(0,bytes.length-65557))throw Error('الملف مش Excel بصيغة ‎.xlsx.');
 const count=u(end+10,2);let pos=u(end+16,4);
 if(count>800||u(end+4,2)!==0||u(end+6,2)!==0)throw Error('ملف Excel غير مدعوم.');
 for(let n=0;n<count;n++){
  if(pos+46>bytes.length||u(pos,4)!==0x02014b50)throw Error('ملف Excel تالف.');
  const nameLen=u(pos+28,2),start=pos+46;
  const name=new TextDecoder().decode(bytes.subarray(start,start+nameLen));
  files.set(name,{method:u(pos+10,2),size:u(pos+24,4),packed:u(pos+20,4),pos:u(pos+42,4)});
  pos=start+nameLen+u(pos+30,2)+u(pos+32,2);
 }
 let read=0;
 return async name=>{
  const f=files.get(name);if(!f)return null;
  if(f.size>24e6||(read+=f.size)>56e6||f.pos+30>bytes.length||u(f.pos,4)!==0x04034b50)throw Error('الملف كبير أو غير مدعوم.');
  const start=f.pos+30+u(f.pos+26,2)+u(f.pos+28,2);
  if(start+f.packed>bytes.length)throw Error('ملف Excel تالف.');
  const raw=bytes.subarray(start,start+f.packed);
  if(f.method===0)return new TextDecoder().decode(raw);
  if(f.method!==8)throw Error('ضغط ملف Excel غير مدعوم.');
  const reader=new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const decoder=new TextDecoder();let total=0,s='';
  try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>f.size||total>24e6)throw Error('ملف Excel تالف.');s+=decoder.decode(value,{stream:true});}}finally{await reader.cancel().catch(()=>{});}
  if(total!==f.size)throw Error('ملف Excel تالف.');
  return s+decoder.decode();
 };
}
function parseXml(src){
 if(!src||/<!DOCTYPE|<!ENTITY/i.test(src))throw Error('محتوى Excel غير مدعوم.');
 const xml=new DOMParser().parseFromString(src,'application/xml');
 if(xml.getElementsByTagName('parsererror').length)throw Error('تعذر قراءة Excel.');
 return xml;
}
function serialDate(value,date1904){
 if(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}/.test(value))return value.slice(0,10);
 if(!Number.isFinite(value)||value<1||value>90000)return null;
 return new Date(Date.UTC(1899,11,30)+(Math.floor(value)+(date1904?1462:0))*86400000).toISOString().slice(0,10);
}
function cells(xml,strings){
 return new Map(local(xml,'row').map(r=>{
  const values=Object.create(null);
  for(const c of local(r,'c')){
   const k=c.getAttribute('r')?.match(/^[A-Z]+/)?.[0],type=c.getAttribute('t'),txt=one(c,'v')?.textContent;
   if(!k)continue;
   values[k]=type==='s'?strings[Number(txt)]??null:type==='inlineStr'?local(c,'t').map(x=>x.textContent).join(''):type==='e'?null:type==='str'||type==='d'?txt:txt==null||txt===''?null:amount(Number(txt));
  }
  return [Number(r.getAttribute('r')),values];
 }));
}
const cents=x=>{const a=amount(x);return a==null?null:Math.round(a*100);};
export async function parseBranchWorkbook(file){
 if(!file||file.size<22||file.size>12e6)throw Error('اختار ملف ‎.xlsx حجمه أقل من ١٢ ميجابايت.');
 const read=zip(new Uint8Array(await file.arrayBuffer()));
 const w=parseXml(await read('xl/workbook.xml')),rel=parseXml(await read('xl/_rels/workbook.xml.rels'));
 const paths=new Map(local(rel,'Relationship').filter(x=>x.getAttribute('TargetMode')!=='External').map(r=>[r.getAttribute('Id'),r.getAttribute('Target')]));
 const sheets=new Map(local(w,'sheet').map(s=>[clean(s.getAttribute('name')),s.getAttribute('r:id')]));
 const sx=await read('xl/sharedStrings.xml');const strings=sx?local(parseXml(sx),'si').map(s=>local(s,'t').map(x=>x.textContent).join('')):[];
 const base=async name=>{
  const path=paths.get(sheets.get(name));
  if(!path)return null;
  const normalized=path.startsWith('/')?path.slice(1):'xl/'+path;
  if(!/^xl\/worksheets\/[\w.-]+\.xml$/.test(normalized))throw Error('مسار أوراق Excel غير مدعوم.');
  return cells(parseXml(await read(normalized)),strings);
 };
 const [data,balance,branch,warehouse,stock]=await Promise.all(['DATA','توريدات','الفرع','حركة المخزن','الجرد'].map(base));
 if(clean(data?.get(3)?.O)!=='باركود'||clean(balance?.get(5)?.A)!=='التاريخ'||clean(balance?.get(3)?.AO)!=='توريد')throw Error('الملف لا يطابق نموذج الفرع المدعوم؛ لم تتغيّر البيانات.');
 const date1904=one(w,'workbookPr')?.getAttribute('date1904')==='1';
 const seen=new Set(),products=[];
 for(const [index,row] of data){
  if(index<4)continue;
  const sku=clean(row.O),category=clean(row.G);
  const name=[row.H,row.I,row.J,row.K].map(clean).filter(Boolean).join(' · ');
  if(!sku||sku==='0'||!category||!name||seen.has(sku))continue;
  seen.add(sku);
  products.push({sku,name,category,boxes:amount(row.M),retailBox:cents(row.B),retailCarton:cents(row.A),wholesaleBox:cents(row.E),wholesaleCarton:cents(row.D)});
 }
 const daily=[...balance].flatMap(([i,row])=>{
  const date=serialDate(row.A,date1904);if(i<6||!date)return [];
  return [{date,sales:cents(row.AN),deposit:cents(row.AO),debt:cents(row.AP)}];
 }).sort((a,b)=>a.date.localeCompare(b.date));
 const reps=[...(branch??new Map())].flatMap(([i,r])=>{
  if(i<6||i>17||!r.A||!clean(r.B)||clean(r.B)==='0')return [];
  return [{code:clean(r.A),name:clean(r.B),vehicle:clean(r.C)&&clean(r.C)!=='0'?clean(r.C):null,channel:clean(r.D)}];
 });
 const transfers=[...(warehouse??new Map())].flatMap(([i,r])=>{
  const date=serialDate(r.A,date1904);if(i<3||!date||clean(r.B)!=='الكمية')return [];
  const incomingFactory=amount(r.D),incomingBranches=amount(r.E),outgoingBranches=amount(r.K),returnFactory=amount(r.J);
  if([incomingFactory,incomingBranches,outgoingBranches,returnFactory].every(x=>x===null||x===0))return [];
  return [{date,incomingFactory,incomingBranches,outgoingBranches,returnFactory}];
 });
 const counts=[...(stock??new Map())].flatMap(([i,r])=>{
  if(i<4||!clean(r.B)||clean(r.B)==='0'||typeof r.B!=='string')return [];
  const counted=['I','J','K','L','M','N','O','P','Q'].some(k=>Number.isFinite(r[k]));
  return [{name:clean(r.B),book:amount(r.D),actual:counted?amount(r.E):null,delta:counted?amount(r.F):null}];
 });
 if(!products.length||!daily.length)throw Error('لم أجد أصنافًا أو سجلات يومية مقروءة في الملف.');
 return {version:1,name:clean(file.name.replace(/\.xlsx$/i,'')).slice(0,160),products,daily,reps,transfers,counts};
}
