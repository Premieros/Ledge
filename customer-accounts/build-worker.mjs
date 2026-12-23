import {readFileSync,writeFileSync} from 'node:fs';
const base=new URL('./',import.meta.url);
const names=['index.html','style.css','app.mjs','model.mjs','workbook.mjs'];
const assets=Object.fromEntries(names.map(n=>['/'+n,readFileSync(new URL(n,base),'utf8')]));
const code='const ASSETS='+JSON.stringify(assets)+';\n'+`export default {fetch(request) {
 const path=new URL(request.url).pathname;
 if(request.method!=='GET'&&request.method!=='HEAD')return new Response('Method not allowed',{status:405});
 const file=path==='/'?'/index.html':path;
 const headers={'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; font-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','Cache-Control':'no-store'};
 if(!Object.hasOwn(ASSETS,file))return new Response('Not found',{status:404,headers});
 headers['Content-Type']=file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8';
 return new Response(request.method==='HEAD'?null:ASSETS[file],{headers});
}};\n`;
writeFileSync(process.argv[2]||'/tmp/ledge-customer-worker.mjs',code);
