export const products = [
 {id:'burrata',name:'Burrata & basil',description:'San Marzano tomato, creamy burrata, fresh basil.',price:185,category:'Classic',image:'burrata.webp',badge:'Bestseller'},
 {id:'mushroom',name:'Woodland mushroom',description:'Roasted mushrooms, mozzarella, garlic and thyme.',price:210,category:'Vegetarian',image:'mushroom.webp'},
 {id:'salami',name:'Hot honey salami',description:'Spicy salami, tomato, mozzarella and a little heat.',price:225,category:'Spicy',image:'salami.webp'},
 {id:'garden',name:'Garden greens',description:'Roasted zucchini, cherry tomatoes, basil and cheese.',price:195,category:'Vegetarian',image:'garden.webp'}
];
export const sizes=[{id:'S',name:'Personal',cm:22,price:0,scale:.83},{id:'M',name:'Regular',cm:28,price:35,scale:.93},{id:'L',name:'Sharing',cm:34,price:70,scale:1}];
export const crusts=[{id:'classic',name:'Classic',price:0},{id:'thin',name:'Thin & crisp',price:0},{id:'stuffed',name:'Cheese-filled',price:25}];
export const extras=[{id:'basil',name:'Fresh basil',price:10,icon:'🌿'},{id:'cheese',name:'Extra cheese',price:25,icon:'🧀'},{id:'mushroom',name:'Mushrooms',price:20,icon:'🍄'},{id:'chili',name:'Chili flakes',price:10,icon:'🌶️'}];
export const stages=[{id:'bake',title:'In the oven',description:'Your pizza is getting its golden crust.',seconds:15},{id:'slice',title:'Cut into slices',description:'Eight slices, ready to share.',seconds:5},{id:'box',title:'Packed with care',description:'Keeping every slice warm.',seconds:5},{id:'ride',title:'On the way',description:'Your demo courier is on the final stretch.',seconds:10},{id:'done',title:'Delivered',description:'Enjoy your pizza!',seconds:0}];
export const money=n=>'EGP '+n.toLocaleString('en-EG');
export const unitPrice=(p,s,c,e=[])=>p.price+(sizes.find(x=>x.id===s)?.price||0)+(crusts.find(x=>x.id===c)?.price||0)+extras.filter(x=>e.includes(x.id)).reduce((n,x)=>n+x.price,0);
export function addItem(items,item){const key=[item.product.id,item.size,item.crust,...[...item.extras].sort()].join('|');const match=items.find(i=>i.key===key);return match?items.map(i=>i.key===key?{...i,qty:i.qty+item.qty}:i):[...items,{...item,key}];}
export function updateQty(items,key,by){return items.map(i=>i.key===key?{...i,qty:i.qty+by}:i).filter(i=>i.qty>0);}
export function totals(items,tip=0){const subtotal=items.reduce((n,i)=>n+unitPrice(i.product,i.size,i.crust,i.extras)*i.qty,0);const delivery=items.length?25:0;return{subtotal,delivery,tip:items.length?tip:0,total:subtotal+delivery+(items.length?tip:0)};}
