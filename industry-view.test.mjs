import test from 'node:test';
import assert from 'node:assert/strict';
import {industryScreen,industryLinks} from './industry-view.mjs';
const h={intro:(a,b,c,d)=>[a,b,c,d].join(' '),link:(a,b)=>a+'#'+b,table:(a,b)=>a.join(' ')+b,cards:x=>JSON.stringify(x),e:x=>String(x),empty:x=>x};
const page=(r,site='')=>industryScreen(r,new URLSearchParams(site?'site='+site:''),true,h);
test('all four previews visibly label examples and stay distinct',()=>{
 assert.equal(industryLinks(true).length,4);
 for(const p of ['factory','branches','representatives','fleet'])assert.match(page(p),/أمثلة افتراضية فقط/);
 assert.match(page('factory'),/الصلاحية/);
 assert.match(page('factory'),/علبة في الكرتونة/);
 assert.match(page('branches'),/#branch-sales/);
 assert.match(page('branches'),/#stock-transfers/);
});
test('site filtering follows the selected branch and distinguishes factory vehicles',()=>{
 assert.match(page('representatives','alex'),/R-02/);
 assert.doesNotMatch(page('representatives','alex'),/R-01|R-03/);
 assert.match(page('fleet','factory'),/F-02/);
 assert.doesNotMatch(page('fleet','factory'),/A-01|C-01|T-01/);
 assert.match(page('fleet','bogus'),/A-01/);
});
