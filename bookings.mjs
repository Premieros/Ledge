import {activeTables} from './floor-layout.mjs';
import {businessDay,businessZone} from './daily.mjs';
const clock=new Intl.DateTimeFormat('en-GB',{timeZone:businessZone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const minutes=s=>{const [h,m]=s.split(':').map(Number);return h*60+m};
const over=(one,two)=>one.start<two.end&&two.start<one.end;
const reservations=db=>db.restaurant.reservations??=[];
const waitlist=db=>db.restaurant.waitlist??=[];
const nameVal=x=>{const v=String(x||'').trim();if(!v||v.length>60)throw Error('Enter a guest name.');return v};
const partyVal=x=>{if(!Number.isInteger(x)||x<1||x>30)throw Error('Enter a party size from 1 to 30.');return x};
const nextId=(list,prefix)=>prefix+(Number(list.at(-1)?.id.slice(1)||0)+1);
const conflict=(db,table,date,start,end,exclude)=>reservations(db).some(r=>r.id!==exclude&&r.table===table&&r.date===date&&r.status==='Booked'&&over(r,{start,end}));
const readyTable=(db,t)=>t&&t.archivedAt==null&&!db.restaurant.drafts[t.id]&&!t.reserved;

export function bookTable(db,{name,party,table,date,time,duration},now=Date.now()){
 const guest=nameVal(name),covers=partyVal(party),t=activeTables(db).find(x=>x.id===table);
 if(!t||covers>t.seats)throw Error('Choose a table with enough seats.');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date+'T12:00Z'))||new Date(date+'T12:00Z').toISOString().slice(0,10)!==date||date<businessDay(now)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw Error('Choose a current or future booking date and time.');
 const start=minutes(time),end=start+duration;
 if(date===businessDay(now)&&start<minutes(clock.format(now)))throw Error('Choose a current or future booking date and time.');
 if(!Number.isInteger(duration)||duration<15||duration>240||end>1440)throw Error('Choose 15–240 minutes within the same day.');
 if(conflict(db,table,date,start,end))throw Error('This table is already booked at that time.');
 const list=reservations(db);const r={id:nextId(list,'B'),name:guest,party:covers,table,date,time,start,end,duration,status:'Booked',createdAt:now};
 list.push(r);return r;
}
export function queueGuest(db,{name,party},now=Date.now()){
 const guest=nameVal(name),covers=partyVal(party),list=waitlist(db);
 const r={id:nextId(list,'W'),name:guest,party:covers,status:'Waiting',createdAt:now};
 list.push(r);return r;
}
export function availableForQueue(db,party,now=Date.now()){
 const d=businessDay(now),m=minutes(clock.format(now));
 return activeTables(db).filter(t=>t.seats>=party&&readyTable(db,t)&&!conflict(db,t.id,d,m,Math.min(1440,m+90)));
}
export function arrivals(db){return {bookings:reservations(db),waiting:waitlist(db)};}
export function seatGuest(db,id,table,now=Date.now()){
 const isBooking=id[0]==='B',r=(isBooking?reservations(db):waitlist(db)).find(x=>x.id===id);
 if(!r||r.status!==(isBooking?'Booked':'Waiting'))throw Error('This guest cannot be seated twice.');
 const assigned=isBooking?r.table:table,t=db.restaurant.tables.find(x=>x.id===assigned);
 if(!readyTable(db,t)||t.seats<r.party)throw Error('This table is not available for the party.');
 const date=businessDay(now),m=minutes(clock.format(now));
 if(isBooking&&r.date!==date)throw Error('This reservation is not for the current business day.');
 if(!isBooking&&!availableForQueue(db,r.party,now).some(x=>x.id===assigned))throw Error('This table has an upcoming reservation.');
 if(isBooking&&conflict(db,assigned,date,m,Math.min(1440,m+Math.max(15,r.duration||90)),r.id))throw Error('This table has another reservation during this service.');
 r.status='Seated';r.seatedAt=now;r.table=assigned;
 db.restaurant.drafts[assigned]={key:assigned,table:t.name,service:'dine_in',customer:r.name,party:r.party,arrivalId:r.id,arrivalIds:[r.id],seatedAt:now,createdAt:now,updatedAt:now,cart:{},notes:{},lines:{},discount:0,payment:'Card'};
 return assigned;
}
export function cancelArrival(db,id,now=Date.now()){
 const rows=id[0]==='B'?reservations(db):waitlist(db),a=rows.find(x=>x.id===id);
 if(!a||!['Booked','Waiting'].includes(a.status))throw Error('Only a pending reservation or wait can be cancelled.');
 a.status='Cancelled';a.cancelledAt=now;return a;
}
export function releaseEmptyTable(db,id,now=Date.now()){
 const d=db.restaurant.drafts[id];
 if(!d?.seatedAt||Object.keys(d.cart).length||Object.keys(d.lines||{}).length)throw Error('Only an empty seated table can be released.');
 for(const key of d.arrivalIds||[d.arrivalId]){const x=[...reservations(db),...waitlist(db)].find(a=>a.id===key);if(x){x.status='Left';x.leftAt=now}}
 delete db.restaurant.drafts[id];return id;
}
export function closeArrivals(db,ids,order){
 for(const key of ids||[]){const x=[...reservations(db),...waitlist(db)].find(a=>a.id===key);if(x?.status==='Seated'){x.status='Completed';x.orderId=order.id;}}
}
export function transferArrivals(db,ids,table){
 for(const key of ids||[]){const x=[...reservations(db),...waitlist(db)].find(a=>a.id===key);if(x?.status==='Seated')x.table=table;}
}
