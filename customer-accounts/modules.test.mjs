import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {createLocalLedgerRepository} from './modules/local-store.mjs';
import {empty,saveProduct,saveCustomer,saveInvoice,addReceipt,addCheque,customerBalance} from './model.mjs';

import {closePeriod} from './modules/administration.mjs';
function fixture(){
 let raw=null,writes=0;
 let tail=Promise.resolve();
 const storage={getItem:()=>raw,setItem:(_k,v)=>{raw=v;writes++}};
 const locks={request:(_name,fn)=>{const next=tail.then(fn);tail=next.catch(()=>{});return next}};
 return {storage,locks,repo:()=>createLocalLedgerRepository({storage,locks}),writes:()=>writes};
}
test('central local repository keeps exact existing schema and serializes revisions across tabs',async()=>{
 const f=fixture(),a=f.repo(),b=f.repo();
 assert.deepEqual(a.read(),empty());
 const [first,second]=await Promise.allSettled([
  a.transact(0,d=>saveProduct(d,{id:'A',name:'A',price:100})),
  b.transact(0,d=>saveProduct(d,{id:'B',name:'B',price:200}))
 ]);
 assert.equal(first.status,'fulfilled');assert.equal(second.status,'rejected');
 assert.equal(second.reason.code,'REVISION_CHANGED');
 assert.deepEqual(b.read(),first.value);assert.equal(first.value.revision,1);
 assert.equal(f.writes(),1);assert.equal(b.read().products.length,1);
});
test('validation leaves durable prior records unchanged and failure cannot report success',async()=>{
 const f=fixture(),r=f.repo();
 await r.transact(0,d=>saveProduct(d,{id:'A',name:'A',price:100}));
 const before=r.read();
 await assert.rejects(r.transact(1,d=>{d.products.push({...d.products[0]});}),/معرّفات مكررة/);
 assert.deepEqual(r.read(),before);assert.equal(f.writes(),1);
 const real=f.storage.setItem;f.storage.setItem=(k,v)=>{real(k,v);throw Error('after write')};
 await assert.rejects(r.transact(1,d=>saveProduct(d,{id:'B',name:'B',price:2})),e=>e.code==='STORAGE_OUTCOME_UNCONFIRMED');
 assert.equal(r.read().revision,2);
 await assert.rejects(r.transact(1,d=>saveProduct(d,{id:'B',name:'repeat',price:2})),e=>e.code==='REVISION_CHANGED');
 assert.equal(r.read().products.length,2);
});
test('worker publishes only explicit app/module assets and no data-write endpoints',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'ledge-modules-'));
 try{
  const out=join(dir,'worker.mjs');
  execFileSync(process.execPath,['customer-accounts/build-worker.mjs',out]);
  const {default:worker}=await import(pathToFileURL(out).href);
  for(const path of ['/','/model.mjs','/modules/core.mjs','/modules/ledger.mjs','/modules/local-store.mjs']){
   const response=await worker.fetch(new Request('https://preview.test'+path));
   assert.equal(response.status,200);
   assert.match(response.headers.get('Content-Security-Policy'),/connect-src 'none'/);
   if(path!=='/')assert.match(response.headers.get('Content-Type'),/javascript/);
  }
  assert.equal((await worker.fetch(new Request('https://preview.test/modules/../README.md'))).status,404);
  assert.equal((await worker.fetch(new Request('https://preview.test/',{method:'POST',body:'no'}))).status,405);
 }finally{rmSync(dir,{recursive:true,force:true})}
});

test('same-key storage upgrade fences the prior schema-1 writer and preserves financial history',async()=>{
 const f=fixture(),repo=f.repo(),db=empty();
 saveCustomer(db,{id:'C',name:'Synthetic customer',start:'2026-12-01'});
 saveProduct(db,{id:'P',name:'Synthetic product',price:10000});
 saveInvoice(db,{id:'I',customerId:'C',date:'2026-12-01',due:'2026-12-05',taxRate:0,lines:[{productId:'P',qty:1,price:10000}]});
 addReceipt(db,{id:'R',invoiceId:'I',date:'2026-12-02',amount:2000,method:'نقدي'});
 addCheque(db,{id:'Q',invoiceId:'I',date:'2026-12-03',due:'2026-12-10',amount:1000,number:'001',bank:'Synthetic bank'});
 closePeriod(db,{id:'CL',through:'2026-12-03',actor:{id:'owner',role:'owner'},operationId:'OP'},{now:()=> '2026-12-23T12:00:00.000Z'});
 f.storage.setItem(repo.key,JSON.stringify(db));const original=structuredClone(db);
 await repo.upgrade();const raw=f.storage.getItem(repo.key);
 assert.equal(JSON.parse(raw).schema,3);assert.deepEqual(repo.read(),original);assert.equal(customerBalance(repo.read(),'C'),8000);
 // The previous workspace e0e09657 read + assertState rejects every non-1 schema
 // before its same-key lock allows a write. Reproduce this exact guard.
 const previousWrite=()=>f.locks.request(repo.key,async()=>{const live=JSON.parse(f.storage.getItem(repo.key));if(![1,2].includes(live?.schema))throw Error('صيغة النسخة غير مدعومة');live.administration=null;f.storage.setItem(repo.key,JSON.stringify(live))});
 await assert.rejects(previousWrite(),/صيغة النسخة غير مدعومة/);
 assert.equal(f.storage.getItem(repo.key),raw);
 await assert.rejects(repo.transact(db.revision,d=>addReceipt(d,{id:'R2',invoiceId:'I',date:'2026-12-03',amount:100,method:'نقدي'})),/مغلقة/);
 assert.equal(f.storage.getItem(repo.key),raw);
});

test('static asset deployment preserves exact allowlist and Worker-first security headers',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'ledge-static-'));
 try{
  execFileSync(process.execPath,['customer-accounts/build-static-worker.mjs',dir]);
  const manifest=JSON.parse(readFileSync(join(dir,'manifest.json'),'utf8'));
  assert.equal(Object.keys(manifest).length,24);assert.ok(manifest['/modules/administration.mjs']);assert.ok(!manifest['/modules/administration.test.mjs']);
  const {default:worker}=await import(pathToFileURL(join(dir,'worker.mjs')).href);
  const env={ASSETS:{fetch:async req=>new Response(readFileSync(join(dir,'assets',new URL(req.url).pathname.slice(1))))}};
  for(const path of ['/','/app.mjs','/modules/local-store.mjs','/fonts/cairo-arabic.woff2']){
   const r=await worker.fetch(new Request('https://preview.test'+path),env);assert.equal(r.status,200);
   assert.equal(r.headers.get('Cache-Control'),'no-store');assert.match(r.headers.get('Content-Security-Policy'),/connect-src 'none'/);
   assert.deepEqual(Buffer.from(await r.arrayBuffer()),readFileSync(join(dir,'assets',path==='/'?'index.html':path.slice(1))));
  }
  assert.equal((await worker.fetch(new Request('https://preview.test/api/data'),env)).status,404);
  assert.equal((await worker.fetch(new Request('https://preview.test/',{method:'POST'}),env)).status,405);
 }finally{rmSync(dir,{recursive:true,force:true})}
});
