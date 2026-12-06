export const businessZone='Africa/Cairo';
const dateFormat=new Intl.DateTimeFormat('en-CA',{timeZone:businessZone,year:'numeric',month:'2-digit',day:'2-digit'});
export function businessDay(at=Date.now()){
 const a=Object.fromEntries(dateFormat.formatToParts(at).map(p=>[p.type,p.value]));
 return a.year+'-'+a.month+'-'+a.day;
}
export function dailyDates(db,now=Date.now()){
 return [...new Set([businessDay(now),...(db.shifts||[]).map(s=>s.businessDate||businessDay(s.openedAt)),...Object.keys(db.dailyClosings||{})])].sort().reverse();
}
export function dailyReport(db,date,now=Date.now()){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>businessDay(now))throw Error('Choose an existing or current business date.');
 if(db.dailyClosings?.[date])return structuredClone(db.dailyClosings[date]);
 const shifts=(db.shifts||[]).filter(s=>(s.businessDate||businessDay(s.openedAt))===date);
 const closed=shifts.filter(s=>s.closedAt!=null&&s.snapshot);
 const totals={}, shiftRows=[];
 for(const shift of closed){
  const s=shift.snapshot;
  const c=totals[s.currency]??={currency:s.currency,shiftCount:0,orders:0,refundCount:0,float:0,cash:0,card:0,refCash:0,refCard:0,paidIn:0,paidOut:0,net:0,expectedCash:0,counted:0,variance:0,channels:{}};
  c.shiftCount++;
  for(const k of ['orders','refundCount','float','cash','card','refCash','refCard','paidIn','paidOut','net','expectedCash','counted','variance'])c[k]+=s[k];
  for(const [k,v] of Object.entries(s.channels||{}))c.channels[k]=(c.channels[k]||0)+v;
  shiftRows.push({id:shift.id,operator:shift.operator,currency:s.currency,openedAt:shift.openedAt,endedAt:shift.closedAt,orders:s.orders,net:s.net,expected:s.expectedCash,counted:s.counted,variance:s.variance});
 }
 return {date,timezone:businessZone,closedAt:null,closedBy:null,note:'',pending:shifts.length-closed.length,shiftRows,totals:Object.values(totals)};
}
export function closeBusinessDay(db,date,{operator,note},now=Date.now()){
 const r=dailyReport(db,date,now),who=String(operator||'').trim(), what=String(note||'').trim();
 if(r.closedAt!=null)throw Error('This business day is already closed.');
 if(r.pending>0)throw Error('Close the remaining shifts for this business day first.');
 if(!r.shiftRows.length)throw Error('There are no saved shifts to close for this day.');
 if(!who||who.length>60||what.length>120)throw Error('Enter a closing name and a short note.');
 if(r.totals.some(x=>x.variance!==0)&&!what)throw Error('Add a note for today’s cash differences.');
 const result={...r,closedAt:now,closedBy:who,note:what};
 (db.dailyClosings??={})[date]=structuredClone(result);
 return structuredClone(result);
}
