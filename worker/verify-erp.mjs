import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {Client} from 'pg';
import {default as worker} from '../dist/ledge-worker.mjs';

const connectionString=process.env.LEDGE_TEST_DATABASE_URL, admin=process.env.LEDGE_TEST_ADMIN_URL;
for(const url of [connectionString,admin]){
 if(!url||new URL(url).hostname!=='127.0.0.1')throw Error('ERP test requires a disposable, loopback PostgreSQL database.');
}
const env={LEDGE_ERP_ENABLED:'1',LEDGE_DB:{connectionString},LEDGE_SETUP:JSON.stringify({manager:'test-mgr',register:'test-reg',kitchen:'test-kit',expires:Date.now()+60000})};
const url='https://erp.test';
async function req(path,{data,cookie,enabled=true}={}){
 const pending=[];
 const res=await worker.fetch(new Request(url+path,{method:data===undefined?'GET':'POST',headers:{...(data===undefined?{}:{Origin:url,'Content-Type':'application/json'}),...(cookie?{Cookie:cookie}:{})},body:data===undefined?undefined:JSON.stringify(data)}),enabled?env:{...env,LEDGE_ERP_ENABLED:'0'},{waitUntil:p=>pending.push(p)});
 await Promise.all(pending);
 return {status:res.status,value:await res.json(),cookie:res.headers.get('set-cookie')?.split(';')[0]};
}
// ERP uses the existing session system, not the legacy roles for ERP authorization.
const dbAdmin=new Client({connectionString:admin});
const runtime=new Client({connectionString});
await dbAdmin.connect();await runtime.connect();
try{
 const fixture=['ledger.rep','ledger.cashier','ledger.manager','ledger.other'];
 const password='isolated-synthetic-erp-run-1';
 const {createStore}=await import('../server/store.mjs');
 const actors=createStore(':memory:',{connection:admin,allowLocalTest:true});
 try{for(const login of fixture)await actors.addUser({login,password,role:'manager'});}finally{await actors.close();}
 await dbAdmin.query(await readFile(new URL('../erp/fixture.sql',import.meta.url),'utf8'));
 await assert.rejects(()=>runtime.query('SELECT * FROM ledge_erp.invoice'),e=>e.code==='42501');
 const cookies={};
 for(const login of fixture){const r=await req('/api/session',{data:{username:login,password}});assert.equal(r.status,200);cookies[login]=r.cookie;}
 const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
 const branch=uid(1),rep=cookies['ledger.rep'],cashier=cookies['ledger.cashier'],manager=cookies['ledger.manager'],other=cookies['ledger.other'];
 const run=(cookie,action,input,extra={})=>req('/api/erp',{cookie,data:{branch,key:randomUUID(),action,input,...extra}});
 const line=(qty,unit='box')=>({product:uid(6),unit,quantity:qty});
 const data={vehicle:uid(3),customer:uid(4),channel:'wholesale',lines:[line(1,'carton'),line(2)]};
 assert.equal((await req('/api/erp',{data:{branch}})).status,401);
 assert.equal((await req('/api/erp',{cookie:manager,enabled:false})).status,404);
 assert.equal((await run(other,'invoice',data,{actor:'ledger.manager'})).status,403);
 assert.equal((await run(cashier,'invoice',data)).status,403);
 assert.equal((await run(rep,'invoice',{...data,customer:uid(5)})).status,403);
 assert.equal((await run(rep,'invoice',{...data,lines:[line(100)]})).status,409);
 assert.equal((await dbAdmin.query('SELECT count(*)::int n FROM ledge_erp.invoice')).rows[0].n,0);
 const first=await req('/api/erp/workspace',{cookie:rep});
 assert.deepEqual(first.value.branches.map(b=>b.id),[branch]);
 const workspace=await req('/api/erp/workspace?branch='+branch,{cookie:rep});
 assert.equal(workspace.value.stock[0].boxes,28);
 assert.equal((await req('/api/erp/workspace?branch='+branch,{cookie:other})).status,403);
 const {date}=workspace.value;
 const base={vehicle:'Synthetic van A',sku:'TEST-BISCUIT',lot:'SYN-OPEN-NEW',expiry:date,box_count:'10'};
 const openingPath='/api/erp/opening';
 const snapshotBefore=(await dbAdmin.query('SELECT sum(boxes)::int n FROM ledge_erp.van_stock')).rows[0].n;
 assert.equal((await req(openingPath,{cookie:rep,data:{branch,rows:[base]}})).status,403);
 const opening=await req(openingPath,{cookie:manager,data:{branch,rows:[base,base,{...base,vehicle:'Different branch'},{...base,lot:'SYN-EXPIRED',expiry:'2020-01-01'},{...base,lot:'xx',expiry:'2026-02-30'}]}});
 assert.equal(opening.status,200);assert.equal(opening.value.valid,1);assert.equal(opening.value.validBoxes,10);assert.equal(opening.value.posted,false);
 assert.ok(opening.value.rows[1].errors.includes('duplicate'));assert.ok(opening.value.rows[2].errors.includes('vehicle'));assert.ok(opening.value.rows[3].errors.includes('expired'));assert.ok(opening.value.rows[4].errors.includes('expiry'));
 assert.equal((await dbAdmin.query('SELECT sum(boxes)::int n FROM ledge_erp.van_stock')).rows[0].n,snapshotBefore);
 const key=randomUUID(), sale=await run(rep,'invoice',data,{key});
 assert.equal(sale.status,200);assert.equal(sale.value.totalCents,16400);
 const invoice=sale.value.invoiceId;
 const specific=await dbAdmin.query('SELECT lot_id,sum(boxes)::int AS qty FROM ledge_erp.stock_issue GROUP BY lot_id ORDER BY lot_id');
 assert.deepEqual(specific.rows,[{lot_id:uid(10),qty:8},{lot_id:uid(11),qty:6}]);
 assert.equal((await run(rep,'invoice',data,{key})).value.replayed,true);
 assert.equal((await run(rep,'invoice',{...data,lines:[line(2)]},{key})).status,409);
 const get=()=>req('/api/erp?'+new URLSearchParams({branch,from:sale.value.businessDate,through:sale.value.businessDate}),{cookie:manager});
 assert.equal((await get()).value.remittancesCents,0);
 assert.equal((await run(rep,'collect',{invoice,amountCents:16401})).status,409);
 assert.equal((await run(rep,'collect',{invoice,amountCents:6000})).value.dueCents,10400);
 assert.equal((await get()).value.remittancesCents,0);
 assert.equal((await run(rep,'remit',{rep:'ledger.rep',amountCents:1})).status,403);
 assert.equal((await run(cashier,'remit',{rep:'ledger.rep',amountCents:6001})).status,409);
 assert.equal((await run(cashier,'remit',{rep:'ledger.rep',amountCents:5500})).value.heldCents,500);
 const report=(await get()).value;
 assert.deepEqual([report.salesCents,report.collectionsCents,report.remittancesCents,report.currentReceivableCents],[16400,6000,5500,10400]);
 const competing={...data,lines:[line(10)]};
 const results=await Promise.all([run(rep,'invoice',competing),run(rep,'invoice',competing)]);
 assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
 assert.equal((await dbAdmin.query('SELECT boxes::int FROM ledge_erp.van_stock WHERE lot_id=$1',[uid(11)])).rows[0].boxes,4);
 assert.equal((await dbAdmin.query('SELECT count(*)::int n FROM ledge_erp.command_log')).rows[0].n,4);
 console.log('PASS: ERP HTTP, branch+role isolation, authenticated actor, FEFO, distinct cash ledgers, rollback, idempotency, concurrency, restricted database role.');
}finally{await runtime.end();await dbAdmin.end();}
