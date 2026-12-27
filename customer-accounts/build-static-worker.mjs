import {readFileSync,writeFileSync,readdirSync,mkdirSync} from 'node:fs';
import {join,dirname,resolve,extname} from 'node:path';
import {createHash} from 'node:crypto';
const root=new URL('./',import.meta.url);
const output=resolve(process.argv[2]||'/tmp/ledge-static-release');
const assets=join(output,'assets');mkdirSync(assets,{recursive:true});
const modules=readdirSync(new URL('modules/',root),{withFileTypes:true}).filter(f=>f.isFile()&&/^[a-z][a-z0-9-]*\.mjs$/.test(f.name)).map(f=>'modules/'+f.name).sort();
const names=['index.html','style.css','app.mjs','model.mjs','workbook.mjs','excel.mjs',...modules,'fonts/cairo-arabic.woff2','fonts/cairo-latin.woff2'];
const manifest={};
for(const name of names){
 const bytes=readFileSync(new URL(name,root)),dest=join(assets,name);mkdirSync(dirname(dest),{recursive:true});writeFileSync(dest,bytes);
 const hash=createHash('sha256').update(bytes.toString('base64')+extname(name).slice(1)).digest('hex').slice(0,32);
 manifest['/'+name]={hash,size:bytes.length};
}
const wrapper='const FILES=new Set('+JSON.stringify(Object.keys(manifest))+');\n'+`export default {async fetch(request,env) {
 const url=new URL(request.url),method=request.method;
 const headers={'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; font-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','Cache-Control':'no-store'};
 if(method!=='GET'&&method!=='HEAD')return new Response('Method not allowed',{status:405,headers});
 const file=url.pathname==='/'?'/index.html':url.pathname;if(!FILES.has(file))return new Response('Not found',{status:404,headers});
 url.pathname=file;url.search='';
 const r=await env.ASSETS.fetch(new Request(url,{method}));
 if(!r.ok)return new Response('Asset unavailable',{status:503,headers});
 headers['Content-Type']=file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.css')?'text/css; charset=utf-8':file.endsWith('.woff2')?'font/woff2':'text/javascript; charset=utf-8';
 return new Response(method==='HEAD'?null:r.body,{status:200,headers});
}};\n`;
writeFileSync(join(output,'worker.mjs'),wrapper);
writeFileSync(join(output,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
writeFileSync(join(output,'metadata-template.json'),JSON.stringify({main_module:'worker.mjs',compatibility_date:'2026-12-23',compatibility_flags:[],bindings:[{name:'ASSETS',type:'assets'}],assets:{config:{run_worker_first:true,html_handling:'none',not_found_handling:'none'}}},null,2)+'\n');
