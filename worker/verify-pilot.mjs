import {strict as assert} from 'node:assert';
import {randomBytes,randomUUID} from 'node:crypto';
import {default as worker} from '../dist/ledge-worker.mjs';
const connectionString=process.env.LEDGE_TEST_DATABASE_URL;
if(!connectionString||new URL(connectionString).hostname!=='127.0.0.1')throw Error('Use a disposable loopback database.');
const roles={register:'ledge.cashier',kitchen:'ledge.kitchen',manager:'ledge.manager'};
const invites=Object.fromEntries(Object.keys(roles).map(role=>[role,randomBytes(24).toString('base64url')]));
const env={LEDGE_DB:{connectionString},LEDGE_SETUP:JSON.stringify({...invites,expires:Date.now()+60000})};
const origin='https://ledge.test';
const password=randomBytes(24).toString('base64url');
async function request(path,{data,cookie,from=origin}={}){
 const pending=[];
 const r=await worker.fetch(new Request(origin+path,{method:data===undefined?'GET':'POST',headers:{...(data===undefined?{}:{'Content-Type':'application/json',Origin:from}),...(cookie?{Cookie:cookie}:{})},body:data===undefined?undefined:JSON.stringify(data)}),env,{waitUntil:p=>pending.push(p)});
 await Promise.all(pending);
 return {status:r.status,headers:r.headers,value:r.headers.get('content-type')?.includes('application/json')?await r.json():await r.text()};
}
assert.equal((await request('/api/health')).status,200);
assert.equal((await request('/api/board')).status,401);
assert.equal((await request('/api/distribution')).status,401);
assert.match((await request('/distribution/')).value,/المصنع والتوزيع/);
assert.equal((await request('/server/kitchen-store.mjs')).status,404);
assert.match((await request('/shared.html')).value,/لوحة الطلبات المشتركة/);
assert.equal((await request('/api/setup',{data:{role:'manager',invite:invites.manager,password},from:'https://untrusted.test'})).status,403);
assert.equal((await request('/api/setup',{data:{role:'manager',invite:invites.kitchen,password}})).status,403);
const cookies={};
for(const [role,username] of Object.entries(roles)){
 const data={role,invite:invites[role],password};
 assert.equal((await request('/api/setup',{data})).status,201);
 assert.equal((await request('/api/setup',{data})).status,409);
 const r=await request('/api/session',{data:{username,password}});
 assert.equal(r.status,200);
 assert.match(r.headers.get('set-cookie'),/__Host-.*HttpOnly; Secure; SameSite=Strict/);
 cookies[role]=r.headers.get('set-cookie').split(';')[0];
}
const dispatch={action:'dispatch',key:randomUUID(),type:'takeaway',items:[{productId:1,qty:1}]};
const reg=cookies.register,kit=cookies.kitchen,mgr=cookies.manager;
assert.equal((await request('/api/distribution',{cookie:reg})).status,403);
assert.equal((await request('/api/distribution',{cookie:kit})).status,403);
const first=await request('/api/distribution',{cookie:mgr});
assert.equal(first.status,200);assert.equal(first.value.rev,0);
const [source]=first.value.state.lots;
const operation={rev:0,key:randomUUID(),kind:'transfer',input:{to:'cairo',vehicle:'f01',lot:source.id,qty:1}};
const d=await request('/api/distribution',{cookie:mgr,data:operation});
assert.equal(d.status,200);assert.equal(d.value.rev,1);
assert.equal((await request('/api/distribution',{cookie:mgr,data:operation})).value.replayed,true);
assert.equal((await request('/api/distribution',{cookie:mgr,data:{...operation,key:randomUUID()}})).status,409);
const read=await request('/api/distribution',{cookie:mgr});
assert.equal(read.value.state.transfers.length,first.value.state.transfers.length+1);
assert.deepEqual(read.value.state.sales,first.value.state.sales);

assert.equal((await request('/api/commands',{cookie:kit,data:dispatch})).status,403);
const sent=await request('/api/commands',{cookie:reg,data:dispatch});
assert.equal(sent.status,200);
assert.equal((await request('/api/commands',{cookie:reg,data:dispatch})).value.replayed,true);
const lineId=sent.value.lineIds[0];
assert.equal((await request('/api/board',{cookie:kit})).value.lines[0].id,lineId);
for(const [expected,next] of [['new','preparing'],['preparing','ready']]){
 assert.equal((await request('/api/commands',{cookie:kit,data:{action:'prepare',key:randomUUID(),lineId,expected,next}})).status,200);
}
assert.equal((await request('/api/audit',{cookie:kit})).status,403);
assert.equal((await request('/api/audit',{cookie:mgr})).value.entries.length>=3,true);
assert.equal((await request('/api/commands',{cookie:reg,data:{action:'serve',key:randomUUID(),lineId,expected:'ready',next:'served'}})).status,200);
assert.equal((await request('/api/board',{cookie:kit})).value.lines.length,0);
console.log('Worker pilot: private one-time setup, Secure session, dispatch, duplicate retry, kitchen preparation and cashier serving passed.');
