import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {isBuiltin} from 'node:module';
const files={
 '/erp/':['erp/ui/index.html','text/html;charset=utf-8'],
 '/erp/excel.mjs':['erp/ui/excel.mjs','text/javascript;charset=utf-8'],
 '/erp/branch-batch.mjs':['erp/ui/branch-batch.mjs','text/javascript;charset=utf-8'],
 '/erp/branch-xlsx.mjs':['erp/ui/branch-xlsx.mjs','text/javascript;charset=utf-8'],
 '/erp/reports.mjs':['erp/ui/reports.mjs','text/javascript;charset=utf-8'],
 '/erp/workspace.mjs':['erp/ui/workspace.mjs','text/javascript;charset=utf-8'],
 '/erp/workspace.css':['erp/ui/workspace.css','text/css;charset=utf-8'],
 '/erp/opening-template.csv':['erp/ui/opening-template.csv','text/csv;charset=utf-8'],
 '/distribution/':['distribution/index.html','text/html;charset=utf-8'],
 '/distribution/app.mjs':['distribution/app.mjs','text/javascript;charset=utf-8'],
 '/distribution/ops.mjs':['distribution/ops.mjs','text/javascript;charset=utf-8'],
 '/distribution/style.css':['distribution/style.css','text/css;charset=utf-8'],
 '/shared.html':['shared.html','text/html;charset=utf-8'],
 '/shared-management.mjs':['shared-management.mjs','text/javascript;charset=utf-8'],
 '/shared.mjs':['shared.mjs','text/javascript;charset=utf-8'],
 '/shared.css':['shared.css','text/css;charset=utf-8'],
 '/styles.css':['styles.css','text/css;charset=utf-8'],
 '/locale.mjs':['locale.mjs','text/javascript;charset=utf-8'],
 '/fonts/cairo-arabic.woff2':['fonts/cairo-arabic.woff2','font/woff2',true],
 '/fonts/cairo-latin.woff2':['fonts/cairo-latin.woff2','font/woff2',true],
 '/setup.html':['worker/setup.html','text/html;charset=utf-8'],
 '/setup.mjs':['worker/setup.mjs','text/javascript;charset=utf-8']
};
const assets=Object.fromEntries(await Promise.all(Object.entries(files).map(async([path,[name,type,bin]])=>[path,[type,await readFile(name,bin?'base64':'utf8'),Boolean(bin)]])));
await mkdir('dist',{recursive:true});
const local=process.env.LEDGE_WORKER_BUILD_MODE==='node-test';
await build({entryPoints:['worker/index.mjs'],bundle:true,minify:true,platform:'node',conditions:local?[]:['workerd','worker'],target:'es2022',format:'esm',outfile:'dist/ledge-worker.mjs',external:['pg-native','cloudflare:sockets'],
 plugins:[{name:'worker-node-interop',setup(b){
  b.onResolve({filter:/^[a-z][a-z_0-9:/-]*$/},args=>{
   if(args.kind!=='require-call')return;
   if(isBuiltin(args.path)||args.path==='cloudflare:sockets')return {path:args.path,namespace:'require-builtin'};
  });
  b.onLoad({filter:/.*/,namespace:'require-builtin'},args=>{
   const spec=args.path.startsWith('cloudflare:')||args.path.startsWith('node:')?args.path:'node:'+args.path;
   return {contents:'import * as mod from '+JSON.stringify(spec)+'; module.exports=mod.default??mod;',loader:'js'};
  });
 }},{name:'static-allowlist',setup(b){
  b.onResolve({filter:/generated-assets\.mjs$/},()=>({path:'ledge-assets',namespace:'assets'}));
  b.onLoad({filter:/.*/,namespace:'assets'},()=>({contents:'export const assets='+JSON.stringify(assets)+';',loader:'js'}));
 }}]
});
