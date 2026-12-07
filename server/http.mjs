import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createStore, BadRequest } from './store.mjs';

const root=new URL('../',import.meta.url);
const staticFiles={
 '/shared.html':['shared.html','text/html;charset=utf-8'],
 '/shared-management.mjs':['shared-management.mjs','text/javascript;charset=utf-8'],
 '/distribution/ops.mjs':['distribution/ops.mjs','text/javascript;charset=utf-8'],
 '/shared.mjs':['shared.mjs','text/javascript;charset=utf-8'],
 '/shared.css':['shared.css','text/css;charset=utf-8'],
 '/styles.css':['styles.css','text/css;charset=utf-8'],
 '/locale.mjs':['locale.mjs','text/javascript;charset=utf-8'],
 '/fonts/cairo-arabic.woff2':['fonts/cairo-arabic.woff2','font/woff2'],
 '/fonts/cairo-latin.woff2':['fonts/cairo-latin.woff2','font/woff2'],
};
const cookieName='ledge_shared_session';
const opaque=(req)=>String(req.headers.cookie||'').split(';').map(part=>part.trim()).find(part=>part.startsWith(cookieName+'='))?.slice(cookieName.length+1);
const bad=(s,m)=>new BadRequest(s,m);
function cookie(value,age,secure){return cookieName+'='+value+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+age+(secure?'; Secure':'')}
const responseHeaders={
 'Cache-Control':'no-store',
 'X-Content-Type-Options':'nosniff',
 'Referrer-Policy':'no-referrer',
 'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
 'Permissions-Policy':'camera=(), microphone=(), geolocation=()'
};
function reply(res,status,payload,headers={}){res.writeHead(status,{...responseHeaders,'Content-Type':'application/json;charset=utf-8',...headers});res.end(status===304?undefined:JSON.stringify(payload))}
async function body(req){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))throw bad(415,'Expected JSON data.');
 const chunks=[];let size=0;if(Number(req.headers['content-length'])>32768)throw bad(413,'Request is too large.');
 for await(const chunk of req){size+=chunk.length;if(size>32768)throw bad(413,'Request is too large.');chunks.push(chunk);}
 try{const v=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!v||typeof v!=='object'||Array.isArray(v))throw Error();return v;}catch{throw bad(400,'Invalid JSON object.')}
}
export function createLedgeServer({filename,origin='',secureCookies=false,now,connection,caFile,allowLocalTest=false}={}){
 if(secureCookies&&!/^https:\/\//.test(origin))throw Error('Configure the public HTTPS origin when secure cookies are enabled.');
 const store=createStore(filename||'./data/ledge-pilot.sqlite',{now,connection,caFile,allowLocalTest});
 const server=createServer({requestTimeout:10000,headersTimeout:7000,maxHeaderSize:8192},async (req,res)=>{
  const method=req.method;
  try{
   if(typeof req.url!=='string'||!req.url.startsWith('/')||req.url.startsWith('//'))throw bad(400,'Invalid request.');
   const path=new URL(req.url,'http://ledge.local').pathname;
   if((method==='GET'||method==='HEAD')&&path==='/'){res.writeHead(302,{...responseHeaders,Location:'/shared.html'});res.end();return}
   if((method==='GET'||method==='HEAD')&&Object.hasOwn(staticFiles,path)){
    const [file,type]=staticFiles[path],buf=await readFile(new URL(file,root));
    res.writeHead(200,{...responseHeaders,'Content-Type':type,'Content-Length':buf.length,...(path.startsWith('/fonts/')?{'Cache-Control':'public,max-age=3600'}:{})});res.end(method==='HEAD'?undefined:buf);return;
   }
   if(!path.startsWith('/api/'))throw bad(404,'Not found.');
   if(method==='POST'){
    const browserOrigin=req.headers.origin,expected=origin||'http://'+req.headers.host;
    if((browserOrigin&&browserOrigin!==expected)||req.headers['sec-fetch-site']==='cross-site')throw bad(403,'Cross-site request not allowed.');
   }
   if(method==='POST'&&path==='/api/session'){
    const b=await body(req),s=await store.authenticate(b.username,b.password,req.socket.remoteAddress);
    const old=opaque(req);if(old)await store.endSession(old);
    reply(res,200,{user:s.user},{'Set-Cookie':cookie(s.token,8*3600,secureCookies)});return;
   }
   const session=opaque(req),user=await store.actor(session);
   if(!user)throw bad(401,'Sign in first.');
   if(method==='POST'&&path==='/api/sign-out'){
    await body(req);await store.endSession(session);reply(res,200,{ok:true},{'Set-Cookie':cookie('',0,secureCookies)});return;
   }
   if(method==='GET'&&path==='/api/board'){
    const snapshot=await store.board(user),etag='"'+snapshot.rev+'-'+user.role+'"';
    if(req.headers['if-none-match']===etag){reply(res,304,null,{ETag:etag});return}
    reply(res,200,snapshot,{ETag:etag});return;
   }
   if(method==='GET'&&path==='/api/audit'){reply(res,200,{entries:await store.audit(user)});return;}
   if(method==='POST'&&path==='/api/commands'){const cmd=await body(req);reply(res,200,await store.command(user,cmd));return;}
   throw bad(404,'Not found.');
  }catch(err){if(!res.headersSent)reply(res,err instanceof BadRequest?err.status:500,{error:err instanceof BadRequest?err.message:'Unable to complete the request.'});else res.end();}
 });
 return {server,store};
}

if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
 const filename=process.env.LEDGE_DB||'./data/ledge-pilot.sqlite';
 const secure=process.env.LEDGE_HTTPS==='1',origin=process.env.LEDGE_ORIGIN||'';
 const host=process.env.LEDGE_HOST||'127.0.0.1', port=Number(process.env.PORT||4174);
 if(!['127.0.0.1','::1','localhost'].includes(host)&&!secure)throw Error('Use HTTPS behind a trusted reverse proxy before exposing the pilot outside localhost.');
 const connection=process.env.LEDGE_DATABASE_URL;
 if(!connection&&process.env.LEDGE_LOCAL_SQLITE!=='1')throw Error('Set LEDGE_DATABASE_URL for Ledge Supabase, or explicitly select LEDGE_LOCAL_SQLITE=1 for a local-only demo.');
 if(!connection&&!['127.0.0.1','::1','localhost'].includes(host))throw Error('SQLite is local-only.');
 const {server,store}=createLedgeServer({filename,secureCookies:secure,origin,connection,caFile:process.env.LEDGE_DB_CA_FILE});
 try{await store.check();}catch{await store.close();throw Error('Ledge database is unavailable or its schema has not been applied.');}
 server.listen(port,host,()=>process.stdout.write('Ledge shared pilot is listening on '+host+':'+port+'\n'));
 const stop=()=>server.close(async()=>{await store.close();process.exit(0)});
 process.on('SIGINT',stop);process.on('SIGTERM',stop);
}
