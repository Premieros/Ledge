import {businessDay} from './daily.mjs';
export const activeTables=db=>db.restaurant.tables.filter(t=>t.archivedAt==null);
export const floorImage=(db,area)=>db.restaurant.floorImages?.[area]||null;
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
export const imageIsSafe=s=>typeof s==='string'&&s.length<=425000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s);
export function setFloorImage(db,area,photo){
 if(!['Main room','Terrace','Private room'].includes(area))throw Error('Choose an area first.');
 if(!photo){if(db.restaurant.floorImages)delete db.restaurant.floorImages[area];return true;}
 if(!imageIsSafe(photo.src)||!(photo.ratio>=0.2&&photo.ratio<=5))throw Error('Choose a valid floor plan image.');
 (db.restaurant.floorImages??={})[area]={src:photo.src,ratio:photo.ratio};
 return true;
}
export function tablePosition(t,i,total){
 const columns=Math.min(Math.max(total,1),4),rows=Math.ceil(Math.max(total,1)/columns);
 return {x:t.mapX??(i%columns+.5)*100/columns,y:t.mapY??(Math.floor(i/columns)+.5)*100/rows};
}
export function moveTableMarker(db,id,x,y){
 const t=activeTables(db).find(t=>t.id===id);
 if(!t||!Number.isFinite(x)||!Number.isFinite(y))throw Error('Choose a valid table position.');
 t.mapX=Math.round(clamp(x,0,100)*10)/10;t.mapY=Math.round(clamp(y,0,100)*10)/10;return t;
}
export function tableIsBusy(db,t,today=businessDay()){
 return !!(t.reserved||db.restaurant.drafts[t.id]||db.restaurant.reservations?.some(r=>r.table===t.id&&(r.status==='Seated'||r.status==='Booked'&&r.date>=today))||db.restaurant.waitlist?.some(r=>r.table===t.id&&r.status==='Seated'));
}
export function archiveTable(db,id,archive=true,now=Date.now()){
 const t=db.restaurant.tables.find(x=>x.id===id);
 if(!t)throw Error('Table not found.');
 if(archive&&tableIsBusy(db,t,businessDay(now)))throw Error('Finish the open order or booking before archiving this table.');
 if(archive)t.archivedAt=now;else delete t.archivedAt;
 return t;
}
export function addFloorTable(db,area,name,seats){
 name=String(name??'').trim();
 if(!['Main room','Terrace','Private room'].includes(area)||name.length<1||name.length>40||!Number.isInteger(seats)||seats<1||seats>30)throw Error('Enter a table name and 1–30 seats.');
 if(db.restaurant.tables.some(t=>t.area===area&&t.name.normalize('NFKC').toLowerCase()===name.normalize('NFKC').toLowerCase()))throw Error('A table with that name already exists in this area.');
 const next=db.restaurant.tables.reduce((max,t)=>Math.max(max,/^T\d+$/.test(t.id)?Number(t.id.slice(1)):0),0)+1;
 const t={id:'T'+next,name,area,seats,reserved:false};db.restaurant.tables.push(t);return t;
}
export async function readFloorImage(file){
 if(!file||!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>8_000_000)throw Error('Choose a JPG, PNG or WebP image up to 8 MB.');
 let bitmap;try{bitmap=await createImageBitmap(file);}catch{throw Error('Choose a valid floor plan image.');}
 try{
  const ratio=bitmap.width/bitmap.height;
  if(ratio<0.2||ratio>5)throw Error('Choose a valid floor plan image.');
  const scale=Math.min(1,1400/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
  for(const quality of [.86,.75,.63,.48]){const src=canvas.toDataURL('image/jpeg',quality);if(imageIsSafe(src))return {src,ratio};}
  throw Error('Choose a smaller floor plan image.');
 }finally{bitmap.close();}
}
