import {Buffer} from 'node:buffer';
import {createHash,timingSafeEqual} from 'node:crypto';
import {createKitchenStore,BadRequest} from '../server/kitchen-store.mjs';
import {workerDatabase} from './postgres.mjs';
import {distribution} from './distribution.mjs';
import {erp,erpWorkspace,openingReview,erpWarehouse,erpReport,erpAccountStatement,erpOpeningBatches} from './erp.mjs';
import {assets} from './generated-assets.mjs';

const headers={
 'Cache-Control':'no-store',
 'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
 'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
 'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'
};
const sessionName='__Host-ledge_shared_session';
const cookie=(value,seconds)=>sessionName+'='+value+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+seconds;
const sessionId=r=>r.headers.get('cookie')?.split(';').map(x=>x.trim()).find(x=>x.startsWith(sessionName+'='))?.slice(sessionName.length+1);
const response=(status,payload,more)=>new Response(status===304?null:JSON.stringify(payload),{status,headers:{...headers,'Content-Type':'application/json;charset=utf-8',...more}});
const bad=(status,message)=>{throw new BadRequest(status,message)};
const sha=x=>createHash('sha256').update(x).digest();
const hashesMatch=(a,b)=>typeof a==='string'&&typeof b==='string'&&timingSafeEqual(sha(a),sha(b));
async function body(req){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')||''))bad(415,'Expected JSON data.');
 if(Number(req.headers.get('content-length'))>32768)bad(413,'Request is too large.');
 const reader=req.body?.getReader(); if(!reader)bad(400,'Missing request body.');
 const chunks=[];let size=0;
 try {
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>32768){await reader.cancel();bad(413,'Request is too large.');}chunks.push(value);}
 }finally{reader.releaseLock();}
 try{const v=JSON.parse(Buffer.concat(chunks).toString('utf8')); if(!v||typeof v!=='object'||Array.isArray(v))throw Error();return v;}
 catch{bad(400,'Invalid JSON object.');}
}

export default {
 async fetch(req,env,ctx){
  const url=new URL(req.url), path=url.pathname, method=req.method;
  let store,db;
  try{
   if((method==='GET'||method==='HEAD')&&path==='/')return new Response(null,{status:302,headers:{...headers,Location:env.LEDGE_ERP_ENABLED==='1'?'/erp/':'/shared.html'}});
   if((path==='/erp'||path.startsWith('/erp/')||path==='/api/erp'||path.startsWith('/api/erp/'))&&env.LEDGE_ERP_ENABLED!=='1')bad(404,'Not found.');
   if((method==='GET'||method==='HEAD')&&path==='/erp')return new Response(null,{status:302,headers:{...headers,Location:'/erp/'}});
   if((method==='GET'||method==='HEAD')&&Object.hasOwn(assets,path)){
    const [type,data,binary]=assets[path];
    return new Response(method==='HEAD'?null:binary?Buffer.from(data,'base64'):data,{headers:{...headers,'Content-Type':type}});
   }
   if(!path.startsWith('/api/'))bad(404,'Not found.');
   if(method==='POST'&&(req.headers.get('origin')!==url.origin||req.headers.get('sec-fetch-site')==='cross-site'))bad(403,'Cross-site request not allowed.');
   db=workerDatabase(env.LEDGE_DB?.connectionString);
   store=createKitchenStore(db);
   if(method==='GET'&&path==='/api/health'){await store.check();return response(200,{ready:true});}
   if(method==='POST'&&path==='/api/setup'){
    const b=await body(req), roles={manager:['ledge.manager','مدير'],register:['ledge.cashier','الكاشير'],kitchen:['ledge.kitchen','المطبخ']};
    let settings;try{settings=JSON.parse(env.LEDGE_SETUP||'null')}catch{}
    if(!settings||Date.now()>=settings.expires||!Object.hasOwn(roles,b.role)||!hashesMatch(b.invite,settings[b.role]))bad(403,'Invalid or expired invitation.');
    const [login,label]=roles[b.role];await store.addUser({login,label,role:b.role,password:b.password});
    return response(201,{login});
   }
   if(method==='POST'&&path==='/api/session'){
    const b=await body(req),s=await store.authenticate(b.username,b.password,req.headers.get('cf-connecting-ip')||'unknown');
    await store.endSession(sessionId(req));
    return response(200,{user:s.user},{'Set-Cookie':cookie(s.token,28800)});
   }
   const session=sessionId(req), user=await store.actor(session);
   if(!user)bad(401,'Sign in first.');
   if(path==='/api/erp/workspace'&&method==='GET')return response(200,await erpWorkspace(db,user,url.searchParams.get('branch')));
   if(path==='/api/erp/warehouse'&&method==='GET')return response(200,await erpWarehouse(db,user,url.searchParams.get('branch')));
   if(path==='/api/erp/reports/account'&&method==='GET')return response(200,await erpAccountStatement(db,user,url.searchParams));
   if(path.startsWith('/api/erp/reports/')&&method==='GET')return response(200,await erpReport(db,user,path.slice('/api/erp/reports/'.length),url.searchParams));
   if(path==='/api/erp/opening/batches'&&method==='GET')return response(200,await erpOpeningBatches(db,user,url.searchParams));
   if(path==='/api/erp/opening'&&method==='POST')return response(200,await openingReview(db,user,await body(req)));
   if(path==='/api/erp'&&(method==='GET'||method==='POST')){
    if(env.LEDGE_ERP_ENABLED!=='1')bad(404,'Not found.');
    return response(200,await erp(db,user,method,url.searchParams,method==='POST'?await body(req):undefined));
   }
   if(path==='/api/distribution'&&(method==='GET'||method==='POST'))return response(200,await distribution(db,user,method==='POST'?await body(req):undefined));
   if(method==='POST'&&path==='/api/sign-out'){await body(req);await store.endSession(session);return response(200,{ok:true},{'Set-Cookie':cookie('',0)});}
   if(method==='GET'&&path==='/api/board'){
    const snap=await store.board(user),etag='"'+snap.rev+'-'+user.role+'"';
    return req.headers.get('if-none-match')===etag?response(304,null,{ETag:etag}):response(200,snap,{ETag:etag});
   }
   if(method==='GET'&&path==='/api/audit')return response(200,{entries:await store.audit(user)});
   if(method==='POST'&&path==='/api/commands')return response(200,await store.command(user,await body(req)));
   bad(404,'Not found.');
  }catch(err){
   if(!(err instanceof BadRequest))console.error('Ledge request failed',err?.code||err?.name||'Error');
   return response(err instanceof BadRequest?err.status:503,{error:err instanceof BadRequest?err.message:'Unable to complete the request.'});
  }finally{if(store)ctx.waitUntil(store.close().catch(()=>{}));}
 }
};
