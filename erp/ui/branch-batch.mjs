export const monthNames=['يناير','فبراير','مارس','أبريل','ابريل','مايو','يونيو','يوليو','أغسطس','اغسطس','سبتمبر','أكتوبر','اكتوبر','نوفمبر','ديسمبر'];
export function outletName(fileName){
 const normalized=String(fileName||'').normalize('NFKC').replace(/\.xlsx$/i,'').trim()
  .replace(/^تقرير\s+/u,'').replace(/^فرع\s+/u,'').replace(/\s*\(\d+\)\s*$/u,'');
 const month=new RegExp('(?:\\s+شهر)?\\s+(?:'+monthNames.join('|')+')(?=\\s|[0-9٠-٩]|$).*$','u');
 return normalized.replace(month,'').trim()||normalized||'فرع';
}
export const outletKey=name=>outletName(name).replace(/[أإآ]/g,'ا').replace(/\s+/g,' ').toLowerCase();
const hasMovement=r=>[r.sales,r.deposit].some(x=>typeof x==='number'&&x!==0);
export function calendarMonths(files){
 const rows=files.flatMap(f=>f.daily);
 const active=rows.filter(hasMovement);
 const source=active.length?active:rows;
 return [...new Set(source.map(x=>x.date.slice(0,7)))].sort().reverse();
}
export function sourceGroups(files){
 const m=new Map();
 for(const f of files){const id=outletKey(f.name);if(!m.has(id))m.set(id,[]);m.get(id).push(f);}
 return m;
}
const movementDate=f=>f.daily.filter(hasMovement).at(-1)?.date||f.daily.at(-1)?.date||'';
export function outletSnapshots(files){
 return [...sourceGroups(files)].map(([id,sources])=>({
  id,name:outletName(sources.at(-1).name),sources,
  latest:[...sources].reverse().sort((a,b)=>movementDate(b).localeCompare(movementDate(a)))[0]
 }));
}
export function dailyForMonth(sources,month){
 const byDate=new Map();
 // Preserve each branch/date at most once. A dated movement takes precedence over a zero-only template row.
 for(const source of sources)for(const row of source.daily)if(row.date.startsWith(month+'-')){
  const old=byDate.get(row.date);
  if(!old||hasMovement(row)||!hasMovement(old))byDate.set(row.date,row);
 }
 return [...byDate.values()].sort((a,b)=>a.date.localeCompare(b.date));
}
const total=(rows,key)=>rows.some(x=>Number.isFinite(x[key]))?rows.reduce((n,x)=>n+(Number.isFinite(x[key])?x[key]:0),0):null;
export function compareOutlets(files,month){
 return outletSnapshots(files).map(o=>{
  const rows=dailyForMonth(o.sources,month), active=rows.filter(hasMovement);
  const latest=(active.length?active:rows).filter(r=>Number.isFinite(r.debt)).at(-1);
  return {id:o.id,name:o.name,sales:total(rows,'sales'),deposit:total(rows,'deposit'),debt:latest?.debt??null,debtDate:latest?.date??null,activeDays:active.length};
 });
}
export async function fingerprint(file){
 const bytes=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
 return new Uint8Array(bytes).reduce((h,b)=>h+b.toString(16).padStart(2,'0'),'');
}
export function addSources(previous,staged){
 const next=[...previous],seen=new Set(previous.flatMap(x=>x.digest?[x.digest]:[]));
 let added=0,duplicate=0;
 for(const f of staged){
  if(seen.has(f.digest)){duplicate++;continue;}
  // Upgrade a legacy browser snapshot if the original file is picked again; do not keep the identical source twice.
  const old=next.findIndex(x=>!x.digest&&x.name===f.name&&JSON.stringify(x.daily)===JSON.stringify(f.daily));
  if(old>=0){next[old]=f;duplicate++;}else{next.push(f);added++;}
  seen.add(f.digest);
 }
 return {files:next,added,duplicate};
}
