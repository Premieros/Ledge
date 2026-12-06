import { Client, types } from 'pg';

export function workerDatabase(connectionString) {
 if (!connectionString) throw Error('Missing Ledge Hyperdrive binding.');
 const client = new Client({ connectionString, connectionTimeoutMillis:5000, query_timeout:8000,
  types:{getTypeParser:(oid,format)=>oid===20&&format!=='binary'?Number:types.getTypeParser(oid,format)} });
 let connection;
 return {
  async transaction(mode,fn) {
   await (connection??=client.connect());
   try {
    await client.query(mode==='snapshot'?'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY':'BEGIN');
    await client.query('SET LOCAL search_path = ledge_kitchen, pg_catalog');
    if(mode==='command') await client.query('SELECT pg_advisory_xact_lock(186217475, 10874)');
    const run=(sql,...params)=>{
     let i=0;
     return client.query(sql.replace(/\?/g,()=>'$'+(++i)).replace(/\bl\.rowid\b/g,'l.line_order'),params);
    };
    const value=await fn({run,all:async(...args)=>(await run(...args)).rows});
    await client.query('COMMIT');
    return value;
   } catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}
  },
  close:()=>connection?client.end():Promise.resolve()
 };
}
