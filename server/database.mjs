import { DatabaseSync } from 'node:sqlite';
import { dirname } from 'node:path';
import { mkdirSync, chmodSync, readFileSync } from 'node:fs';
import pg from 'pg';

export function sqlite(filename, schema) {
 if (filename !== ':memory:') mkdirSync(dirname(filename), {recursive:true,mode:0o700});
 const db = new DatabaseSync(filename);
 if (filename !== ':memory:') chmodSync(filename,0o600);
 db.exec(schema);
 const sql = { all:(q,...a)=>db.prepare(q).all(...a), run:(q,...a)=>db.prepare(q).run(...a) };
 let tail = Promise.resolve();
 function transaction(mode, fn) {
  const result = tail.then(async()=>{
   db.exec(mode==='command' ? 'BEGIN IMMEDIATE' : 'BEGIN');
   try { const value=await fn(sql); db.exec('COMMIT'); return value; }
   catch(error){ db.exec('ROLLBACK'); throw error; }
  });
  tail=result.catch(()=>{});
  return result;
 }
 return {transaction,close:async()=>{await tail;db.close();}};
}

const projectRef='azuulxhfpzptkvynhspp';
function validateConnection(connection, allowLocalTest) {
 const u = new URL(connection);
 if (!['postgres:','postgresql:'].includes(u.protocol)||u.search||u.hash||u.pathname!=='/postgres'||!u.password) throw Error('Use a PostgreSQL URL without options and with a password.');
 if (allowLocalTest && ['localhost','127.0.0.1'].includes(u.hostname)) return;
 const direct=u.hostname==='db.'+projectRef+'.supabase.co' && u.username==='ledge_runtime';
 const pooler=/^aws-[0-9]+-eu-west-1\.pooler\.supabase\.com$/.test(u.hostname) && u.username==='ledge_runtime.'+projectRef;
 if ((!direct && !pooler) || (u.port && u.port!=='5432')) throw Error('Use the dedicated Ledge project and its ledge_runtime account over direct or session-mode TLS.');
 if (allowLocalTest) throw Error('Local test connections must be loopback.');
}
function compile(statement){
 let index=0;
 return statement.replace(/\?/g,()=>'$'+(++index)).replace(/\bl\.rowid\b/g,'l.line_order');
}

export function postgres(connection,{caFile,allowLocalTest=false}={}) {
 validateConnection(connection,allowLocalTest);
 const ssl = allowLocalTest ? false : {rejectUnauthorized:true,...(caFile?{ca:readFileSync(caFile,'utf8')}:{})};
 const pool = new pg.Pool({connectionString:connection,ssl,max:5,connectionTimeoutMillis:5000,idleTimeoutMillis:10000,statement_timeout:8000,
  types:{getTypeParser:(oid,format)=>oid===20&&format!=='binary'?Number:pg.types.getTypeParser(oid,format)}});
 pool.on('error',()=>process.stderr.write('Idle Ledge database connection was closed.\n'));
 async function transaction(mode,fn){
  const client=await pool.connect();
  let discard=false;
  try {
   await client.query(mode==='snapshot'?'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY':'BEGIN');
   await client.query('SET LOCAL search_path = ledge_kitchen, pg_catalog');
   if(mode==='command') await client.query('SELECT pg_advisory_xact_lock(186217475, 10874)');
   const sql={
    all:async(q,...args)=>(await client.query(compile(q),args)).rows,
    run:async(q,...args)=>client.query(compile(q),args)
   };
   const value=await fn(sql);
   await client.query('COMMIT');
   return value;
  } catch(error){
   try {await client.query('ROLLBACK');} catch {discard=true;}
   throw error;
  } finally {client.release(discard);}
 }
 return {transaction,close:()=>pool.end()};
}
