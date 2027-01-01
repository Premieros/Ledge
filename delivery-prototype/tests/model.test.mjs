import test from 'node:test';import assert from 'node:assert/strict';import {products,unitPrice,addItem,updateQty,totals,stages} from '../src/model.js';
const item={product:products[1],size:'L',crust:'stuffed',extras:['basil','cheese'],qty:2};
test('size crust extras price',()=>assert.equal(unitPrice(item.product,item.size,item.crust,item.extras),340));
test('quantity merges identical pizza configurations',()=>{const a=addItem([],item);const b=addItem(a,{...item,extras:['cheese','basil'],qty:1});assert.equal(b.length,1);assert.equal(b[0].qty,3);assert.equal(addItem(b,{...item,size:'M'}).length,2)});
test('cart totals, delivery and tip',()=>assert.deepEqual(totals(addItem([],item),20),{subtotal:680,delivery:25,tip:20,total:725}));
test('removing last unit clears all fees',()=>{const a=addItem([],{...item,qty:1});assert.deepEqual(totals(updateQty(a,a[0].key,-1),20),{subtotal:0,delivery:0,tip:0,total:0})});
test('tracking through delivery',()=>assert.deepEqual(stages.map(s=>s.id),['bake','slice','box','ride','done']));
