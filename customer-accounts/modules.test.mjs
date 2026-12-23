import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {createLocalLedgerRepository} from './modules/local-store.mjs';
import {empty,saveProduct} from './model.mjs';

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
