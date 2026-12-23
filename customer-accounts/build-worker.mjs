import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
const base=new URL('./',import.meta.url);
const domainModules=readdirSync(new URL('modules/',base),{withFileTypes:true}).filter(f=>f.isFile()&&/^[a-z][a-z0-9-]*\.mjs$/.test(f.name)).map(f=>'modules/'+f.name).sort();
const names=['index.html','style.css','app.mjs','model.mjs','workbook.mjs','excel.mjs',...domainModules];
const assets=Object.fromEntries(names.map(n=>['/'+n,readFileSync(new URL(n,base),'utf8')]));
const fonts=Object.fromEntries(['cairo-arabic.woff2','cairo-latin.woff2'].map(n=>['/fonts/'+n,readFileSync(new URL('fonts/'+n,base)).toString('base64')]));
const code='const ASSETS='+JSON.stringify(assets)+';\nconst FONTS='+JSON.stringify(fonts)+';\n'+`export default {fetch(request) {
 const path=new URL(request.url).pathname;
 if(request.method!=='GET'&&request.method!=='HEAD')return new Response('Method not allowed',{status:405});
 const file=path==='/'?'/index.html':path;
 const headers={'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; font-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','Cache-Control':'no-store'};
 if(Object.hasOwn(FONTS,file)){headers['Content-Type']='font/woff2';return new Response(request.method==='HEAD'?null:Uint8Array.from(atob(FONTS[file]),c=>c.charCodeAt(0)),{headers})}
 if(!Object.hasOwn(ASSETS,file))return new Response('Not found',{status:404,headers});
 headers['Content-Type']=file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8';
 return new Response(request.method==='HEAD'?null:ASSETS[file],{headers});
}};\n`;
writeFileSync(process.argv[2]||'/tmp/ledge-customer-worker.mjs',code);
