import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const {chromium}=createRequire(process.env.DASHBOARD_PLAYWRIGHT_PACKAGE)('playwright');
const server=spawn('python3',['-m','http.server','8765','--bind','127.0.0.1','--directory','agent-dashboard'],{stdio:'ignore'});
let browser;
try{
  for(let i=0;i<40;i++){try{if((await fetch('http://127.0.0.1:8765')).ok)break;}catch{} await new Promise(r=>setTimeout(r,150));}
  browser=await chromium.launch({headless:true});const page=await browser.newPage({viewport:{width:375,height:812}});const errors=[];page.on('pageerror',e=>errors.push(e.message));let external=0;await page.route('**/*',r=>{if(new URL(r.request().url()).hostname!=='127.0.0.1'){external++;return r.abort();}return r.continue()});
  await page.goto('http://127.0.0.1:8765');
  assert.match(await page.locator('#tasks').innerText(),/لا توجد لقطة/);
  const time='2026-01-01T12:00:00Z';
  const fixture={version:1,checkedAt:time,source:'Synthetic fixture',tasks:[{id:'fixture',title:'<img src=x onerror=alert(1)>',actor:'Test',role:'Test',status:'passed',updatedAt:time,assignment:'Synthetic assignment',summary:'Synthetic result',steps:[],evidence:[{label:'Evidence',url:'https://github.com/example/example/pull/1'}]}]};
  await page.locator('#import').setInputFiles({name:'fixture.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});
  await page.getByRole('heading',{name:fixture.tasks[0].title}).waitFor();
  assert.equal(await page.locator('#tasks img').count(),0);
  assert.equal(await page.getByRole('link',{name:'Evidence'}).getAttribute('href'),fixture.tasks[0].evidence[0].url);
  await page.locator('#status').selectOption('failed');assert.match(await page.locator('#tasks').innerText(),/لا توجد مهام تطابق/);
  await page.locator('#status').selectOption('passed');await page.getByRole('heading',{name:fixture.tasks[0].title}).waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
  await page.locator('#clear').click();assert.match(await page.locator('#tasks').innerText(),/لا توجد لقطة/);
  assert.equal(external,0);assert.deepEqual(errors,[]);console.log('PASS: actual mobile browser import/filter/clear, escaped text, zero external requests');
}finally{if(browser)await browser.close();server.kill();}
