import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {createLedgeServer} from './http.mjs';

async function start(filename,connection){
 const x=createLedgeServer({filename,connection,allowLocalTest:Boolean(connection)});
 await x.store.check();
 await new Promise(resolve=>x.server.listen(0,'127.0.0.1',resolve));
 const home='http://127.0.0.1:'+x.server.address().port;
 const close=async()=>{await new Promise(resolve=>x.server.close(resolve));await x.store.close()};
 return {...x,home,close};
}
async function api(home,path,{data,cookie,tag,origin}={}){
 const headers={...(cookie?{Cookie:cookie}:{}),...(tag?{'If-None-Match':tag}:{}),...(origin?{Origin:origin}:{})};
 if(data!==undefined)headers['Content-Type']='application/json';
 const r=await fetch(home+path,{headers,method:data===undefined?'GET':'POST',body:data===undefined?undefined:JSON.stringify(data)});
 return {status:r.status,data:r.status===304?null:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0],fullCookie:r.headers.get('set-cookie'),etag:r.headers.get('etag')};
}
const backends=[['SQLite',undefined]];
if(process.env.LEDGE_TEST_DATABASE_URL)backends.push(['PostgreSQL',process.env.LEDGE_TEST_DATABASE_URL]);
for(const [backend,connection] of backends)test('register and KDS synchronize through '+backend+', prevent duplicate sends and enforce roles',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'ledge-service-')), filename=join(dir,'pilot.sqlite');
 let x=await start(filename,connection);
 try{
  const users=[['demo.cashier','register'],['demo.kitchen','kitchen'],['demo.manager','manager']];
  // Use test-only credentials in a separate temporary database.
  for(const [login,role] of users)await x.store.addUser({login:login+'2',role,password:'fixture-only-very-long-2026'});
  const login=async(who)=>api(x.home,'/api/session',{data:{username:who+'2',password:'fixture-only-very-long-2026'},origin:x.home});
  assert.equal((await api(x.home,'/api/board')).status,401);
  const reg=await login('demo.cashier'),kit=await login('demo.kitchen'),mgr=await login('demo.manager');
  for(const s of [reg,kit,mgr]){assert.ok(s.cookie);assert.match(s.fullCookie,/HttpOnly; SameSite=Strict/);}
  const before=await api(x.home,'/api/board',{cookie:kit.cookie});
  assert.equal(before.status,200);assert.equal(before.data.lines.length,0);assert.equal(before.data.products.length,0);
  assert.equal((await api(x.home,'/api/board',{cookie:kit.cookie,tag:before.etag})).status,304);

  const input={action:'dispatch',key:randomUUID(),type:'dine_in',tableId:'T1',items:[{productId:1,qty:1,note:'No garnish'}]};
  assert.equal((await api(x.home,'/api/commands',{cookie:kit.cookie,data:input})).status,403);
  assert.equal((await api(x.home,'/api/commands',{cookie:reg.cookie,data:input,origin:'https://example.invalid'})).status,403);
  const [a,b]=await Promise.all([api(x.home,'/api/commands',{cookie:reg.cookie,data:input}),api(x.home,'/api/commands',{cookie:reg.cookie,data:input})]);
  assert.equal(a.status,200);assert.equal(b.status,200);assert.deepEqual(a.data.lineIds,b.data.lineIds);assert.ok(a.data.replayed||b.data.replayed);
  assert.equal((await api(x.home,'/api/commands',{cookie:reg.cookie,data:{...input,tableId:'T2'}})).status,409);
  const visible=await api(x.home,'/api/board',{cookie:kit.cookie,tag:before.etag});
  assert.equal(visible.data.lines.length,1);assert.equal(visible.data.lines[0].note,'No garnish');assert.equal(visible.data.tickets[0].tableId,'T1');

  const prepare={action:'prepare',key:randomUUID(),lineId:a.data.lineIds[0],expected:'new',next:'preparing'};
  assert.equal((await api(x.home,'/api/commands',{cookie:reg.cookie,data:prepare})).status,403);
  assert.equal((await api(x.home,'/api/commands',{cookie:kit.cookie,data:prepare})).status,200);
  assert.equal((await api(x.home,'/api/commands',{cookie:kit.cookie,data:{...prepare,key:randomUUID()}})).status,409);
  assert.equal((await api(x.home,'/api/commands',{cookie:kit.cookie,data:{...prepare,key:randomUUID(),expected:'preparing',next:'ready'}})).status,200);
  assert.equal((await api(x.home,'/api/board',{cookie:reg.cookie})).data.lines[0].state,'ready');
  assert.equal((await api(x.home,'/api/audit',{cookie:kit.cookie})).status,403);
  assert.equal((await api(x.home,'/api/audit',{cookie:mgr.cookie})).data.entries.length,3);

  await x.close();x=await start(filename,connection);
  assert.equal((await api(x.home,'/api/board',{cookie:reg.cookie})).data.lines[0].state,'ready');
  const finish={action:'serve',key:randomUUID(),lineId:a.data.lineIds[0],expected:'ready',next:'served'};
  assert.equal((await api(x.home,'/api/commands',{cookie:kit.cookie,data:finish})).status,403);
  assert.equal((await api(x.home,'/api/commands',{cookie:reg.cookie,data:finish})).status,200);
  assert.equal((await api(x.home,'/api/board',{cookie:kit.cookie})).data.tickets.length,0);
  // Invalid logins must commit throttling, not roll back the failed attempt.
  for(let i=0;i<6;i++)assert.equal((await api(x.home,'/api/session',{data:{username:'invalid.'+backend.toLowerCase(),password:'incorrect'}})).status,401);
  assert.equal((await api(x.home,'/api/session',{data:{username:'invalid.'+backend.toLowerCase(),password:'incorrect'}})).status,429);
  assert.equal((await api(x.home,'/api/sign-out',{cookie:reg.cookie,data:{}})).status,200);
  assert.equal((await api(x.home,'/api/board',{cookie:reg.cookie})).status,401);
 }finally{await x.close();await rm(dir,{recursive:true,force:true})}
});
test('static app is served without exposing source, accounts, or database files',async()=>{
 const x=await start(':memory:');
 try{
  const page=await fetch(x.home+'/');
  assert.equal(page.status,200);assert.match(await page.text(),/لوحة الطلبات المشتركة/);assert.match(page.headers.get('Content-Security-Policy'),/frame-ancestors 'none'/);
  assert.equal((await fetch(x.home+'/server/store.mjs')).status,404);
  assert.equal((await fetch(x.home+'/data/ledge-pilot.sqlite')).status,404);
 }finally{await x.close()}
});
