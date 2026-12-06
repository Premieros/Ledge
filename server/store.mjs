import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { sqlite, postgres } from './database.mjs';
import { restaurantSeed } from '../restaurant.mjs';

export class BadRequest extends Error { constructor(status,message){super(message);this.status=status} }
const need=(v,code,msg)=>{if(!v)throw new BadRequest(code,msg);return v};
const sha=x=>createHash('sha256').update(x).digest('hex');
const authName=x=>String(x||'').trim().toLowerCase();
const token=()=>randomBytes(32).toString('hex');
const salt=()=>randomBytes(16).toString('hex');
const hash=(password,s)=>scryptSync(password,s,32,{N:32768,r:8,p:3,maxmem:64*1024*1024});
const dummySalt=salt(),dummy=hash('not-a-password',dummySalt);
const roles=new Set(['manager','register','kitchen']);
const permissions={dispatch:new Set(['manager','register']),prepare:new Set(['manager','kitchen']),serve:new Set(['manager','register'])};
const catalog=restaurantSeed();
const products=catalog.products.map(({id,name,station})=>({id,name,station}));
const tables=catalog.restaurant.tables.map(({id,name,area,seats})=>({id,name,area,seats}));
const productById=new Map(products.map(p=>[p.id,p]));
const tableById=new Map(tables.map(t=>[t.id,t]));
const text=(x,limit,fallback='')=>{need(x==null||typeof x==='string',400,'Invalid text value.');const v=(x??fallback).trim();need(v.length<=limit,400,'Text is too long.');return v;};
const idempotency=/^[A-Za-z0-9_-]{20,80}$/;

const localSchema=`
  PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 4000;
  CREATE TABLE IF NOT EXISTS users (login TEXT PRIMARY KEY, label TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('manager','register','kitchen')), salt TEXT NOT NULL, pw BLOB NOT NULL) STRICT;
  CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, login TEXT NOT NULL REFERENCES users(login), expires INTEGER NOT NULL) STRICT;
  CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);
  CREATE TABLE IF NOT EXISTS attempts (key TEXT PRIMARY KEY, expires INTEGER NOT NULL, failed INTEGER NOT NULL) STRICT;
  CREATE TABLE IF NOT EXISTS tickets (id TEXT PRIMARY KEY, table_id TEXT NOT NULL, type TEXT NOT NULL CHECK(type IN ('dine_in','takeaway')), created_at INTEGER NOT NULL, closed INTEGER NOT NULL DEFAULT 0, opened_by TEXT NOT NULL REFERENCES users(login)) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS one_live_ticket ON tickets(table_id) WHERE closed=0 AND table_id!='';
  CREATE TABLE IF NOT EXISTS lines (id TEXT PRIMARY KEY, ticket_id TEXT NOT NULL REFERENCES tickets(id), product_id INTEGER NOT NULL, qty INTEGER NOT NULL CHECK(qty BETWEEN 1 AND 99), note TEXT NOT NULL, station TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('new','preparing','ready','served')), updated_at INTEGER NOT NULL) STRICT;
  CREATE INDEX IF NOT EXISTS lines_ticket ON lines(ticket_id);
  CREATE TABLE IF NOT EXISTS commands (actor TEXT NOT NULL REFERENCES users(login), client_key TEXT NOT NULL, fingerprint TEXT NOT NULL, result TEXT NOT NULL, PRIMARY KEY(actor,client_key)) STRICT;
  CREATE TABLE IF NOT EXISTS audit (rev INTEGER PRIMARY KEY, actor TEXT NOT NULL REFERENCES users(login), action TEXT NOT NULL, target TEXT NOT NULL, result TEXT NOT NULL, at INTEGER NOT NULL) STRICT;

`;

export function createStore(filename,{now=Date.now,connection,caFile,allowLocalTest=false}={}){
 const db=connection ? postgres(connection,{caFile,allowLocalTest}) : sqlite(filename,localSchema);
 const transaction=(mode,fn)=>db.transaction(mode,sql=>fn({
  query:sql.all,run:sql.run,get:async(q,...a)=>(await sql.all(q,...a))[0]
 }));
 const write=fn=>transaction('command',fn);
 const read=fn=>transaction('snapshot',fn);
 function addUser({login,password,role,label}){ return write(async({get,run})=>{
  const name=authName(login);need(/^[a-z][a-z0-9._-]{2,39}$/.test(name),400,'Username must contain 3–40 allowed characters.');
  need(roles.has(role),400,'Invalid role.');need(typeof password==='string'&&password.length>=12&&password.length<=200,400,'Use a password of 12–200 characters.');
  const s=salt(),pw=hash(password,s);need(!(await get('SELECT 1 FROM users WHERE login=?',name)),409,'Username already exists.');
  await run('INSERT INTO users VALUES (?,?,?,?,?)',name,text(label,60,name)||name,role,s,pw);
  return {login:name,label:text(label,60,name)||name,role};
 });}
 async function authenticate(login,password,ip){
  const result=await write(async({get,run})=>{
  const loginName=authName(login),t=now();
  need(typeof password==='string'&&password.length<=200&&loginName.length<=40,401,'Invalid username or password.');
  const keys=['ip:'+sha(ip||'local'),'user:'+sha(loginName)];
  await run('DELETE FROM attempts WHERE expires<=?',t);
  for(const [i,k] of keys.entries())need(((await get('SELECT failed FROM attempts WHERE key=?',k))?.failed||0)<(i===0?24:6),429,'Too many attempts. Try again later.');
  const u=await get('SELECT * FROM users WHERE login=?',loginName);
  const match=timingSafeEqual(hash(password,u?.salt||dummySalt),u?.pw||dummy);
  if(!u||!match){
   for(const k of keys)await run('INSERT INTO attempts VALUES (?,?,1) ON CONFLICT(key) DO UPDATE SET failed=attempts.failed+1',k,t+600000);
   return null;
  }
  await run('DELETE FROM attempts WHERE key=?',keys[1]);await run('DELETE FROM sessions WHERE expires<=?',t);
  const id=token(),expires=t+8*3600000;await run('INSERT INTO sessions VALUES (?,?,?)',sha(id),u.login,expires);
  return {token:id,expires,user:{login:u.login,label:u.label,role:u.role}};
  });
  return need(result,401,'Invalid username or password.');
 }
 function actor(id){
  if(!/^[a-f0-9]{64}$/.test(id||''))return null;
  return read(async({get})=>(await get('SELECT u.login,u.label,u.role FROM sessions s JOIN users u ON u.login=s.login WHERE s.hash=? AND s.expires>?',sha(id),now()))||null);
 }
 function endSession(id){if(/^[a-f0-9]{64}$/.test(id||''))return write(({run})=>run('DELETE FROM sessions WHERE hash=?',sha(id)));}
 async function revision(get){return (await get('SELECT COALESCE(MAX(rev),0) AS rev FROM audit')).rev}
 function board(user){return read(async({get,query})=>{
  need(user,401,'Sign in first.');
  return {rev:await revision(get),user,products:user.role==='kitchen'?[]:products,tables,
   tickets:await query('SELECT id,table_id AS "tableId",type,created_at AS "createdAt" FROM tickets WHERE closed=0 ORDER BY created_at DESC LIMIT 100'),
   lines:(await query(`SELECT l.id,l.ticket_id AS "ticketId",l.product_id AS "productId",l.qty,l.note,l.station,l.state,l.updated_at AS "updatedAt"
         FROM lines l WHERE l.ticket_id IN (SELECT id FROM tickets WHERE closed=0 ORDER BY created_at DESC LIMIT 100)
         AND (? != 'kitchen' OR l.state!='served') ORDER BY l.rowid`,user.role)).map(x=>({...x,name:productById.get(x.productId)?.name||'Dish'}))};
 });}
 function command(user,input){
  need(user,401,'Sign in first.');
  need(input&&typeof input==='object'&&!Array.isArray(input),400,'Invalid action.');
  const {action,key}=input;
  need(Object.hasOwn(permissions,action),400,'Unknown action.');need(permissions[action].has(user.role),403,'Your role does not allow this action.');
  need(typeof key==='string'&&idempotency.test(key),400,'Invalid operation key.');
  let body;
  if(action==='dispatch'){
   const type=input.type,tableId=text(input.tableId,8);
   need((type==='dine_in'&&tableById.has(tableId))||(type==='takeaway'&&!tableId),400,'Invalid table or service type.');
   need(Array.isArray(input.items)&&input.items.length>0&&input.items.length<=30,400,'Add 1–30 lines.');
   const items=input.items.map(item=>{
    need(item&&typeof item==='object'&&!Array.isArray(item),400,'Invalid dish line.');const {productId,qty,note}=item;
    need(productById.has(productId)&&Number.isInteger(qty)&&qty>=1&&qty<=99,400,'Check product and quantity.');
    return {productId,qty,note:text(note,120)};
   });
   body={type,tableId,items};
  }else{
   const lineId=text(input.lineId,40),next=text(input.next,16),expected=text(input.expected,16);
   need(action==='prepare'?(expected==='new'&&next==='preparing')||(expected==='preparing'&&next==='ready'):expected==='ready'&&next==='served',400,'Invalid kitchen transition.');
   body={lineId,expected,next};
  }
  const fingerprint=sha(JSON.stringify([action,body]));
  return write(async({get,run})=>{
   const prior=await get('SELECT fingerprint,result FROM commands WHERE actor=? AND client_key=?',user.login,key);
   if(prior){need(prior.fingerprint===fingerprint,409,'Operation key already used for another action.');return {...JSON.parse(prior.result),replayed:true};}
   const t=now();let target,result;
   if(action==='dispatch'){
    let ticket=body.tableId&&await get('SELECT id FROM tickets WHERE table_id=? AND closed=0',body.tableId);
    if(!ticket){
     need((await get('SELECT COUNT(*) AS n FROM tickets WHERE closed=0')).n<100,409,'Finish some tickets before opening another.');
     ticket={id:randomUUID()};await run('INSERT INTO tickets(id,table_id,type,created_at,opened_by) VALUES(?,?,?,?,?)',ticket.id,body.tableId,body.type,t,user.login);
    }
    target=ticket.id;
    need((await get('SELECT COUNT(*) AS n FROM lines WHERE ticket_id=?',target)).n+body.items.length<=150,409,'This ticket already has too many lines.');
    const lineIds=[];
    for(const item of body.items){
     const line=randomUUID();lineIds.push(line);const p=productById.get(item.productId);
     await run('INSERT INTO lines(id,ticket_id,product_id,qty,note,station,state,updated_at) VALUES (?,?,?,?,?,?,?,?)',line,target,p.id,item.qty,item.note,p.station,'new',t);
    }
    result={ticketId:target,lineIds};
   }else{
    const line=await get('SELECT l.state,l.ticket_id AS "ticketId" FROM lines l JOIN tickets t ON t.id=l.ticket_id WHERE l.id=? AND t.closed=0',body.lineId);
    need(line,404,'Dish is not on the active board.');need(line.state===body.expected,409,'Dish state changed. Refresh and try again.');
    await run('UPDATE lines SET state=?,updated_at=? WHERE id=?',body.next,t,body.lineId);
    if(body.next==='served'&&!(await get("SELECT 1 FROM lines WHERE ticket_id=? AND state!='served'",line.ticketId)))await run('UPDATE tickets SET closed=1 WHERE id=?',line.ticketId);
    target=body.lineId;result={ticketId:line.ticketId,lineId:target,state:body.next};
   }
   result.rev=(await get('INSERT INTO audit(actor,action,target,result,at) VALUES(?,?,?,?,?) RETURNING rev',user.login,action,target,JSON.stringify(result),t)).rev;
   await run('INSERT INTO commands VALUES(?,?,?,?)',user.login,key,fingerprint,JSON.stringify(result));
   return result;
  });
 }
 function audit(user){need(user?.role==='manager',403,'Manager access required.');return read(({query})=>query('SELECT rev,actor,action,target,at FROM audit ORDER BY rev DESC LIMIT 100'));}
 return {addUser,authenticate,actor,endSession,board,command,audit,check:()=>read(({get})=>revision(get)),close:db.close};
}
