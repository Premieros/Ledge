import {createHash} from 'node:crypto';
import {BadRequest} from '../server/kitchen-store.mjs';
import {day,seed,transact} from '../distribution/ops.mjs';
const commands=new Set(['produce','transfer','receive','load','unload','sale','collect','return','deposit','cashOut','count','close']);
const bad=(status,message,code)=>{throw new BadRequest(status,message,code)};
const previewSeed=()=>seed(Date.parse(day()+'T00:00:00Z'));
const doc=r=>r?{rev:r.rev,state:r.state}:{rev:0,state:previewSeed()};

export function distribution(db,user,data) {
 if(user?.role!=='manager') bad(403,'وحدة المصنع تجريبية ومتاحة لحساب مدير Ledge.');
 if(data===undefined){
  return db.transaction('snapshot',async({all})=>doc((await all('SELECT rev,state FROM distribution_pilot WHERE id=1'))[0]));
 }
 const {rev,kind,input,key}=data;
 if(!commands.has(kind)||!Number.isInteger(rev)||rev<0||!input||typeof input!=='object'||Array.isArray(input)||
    typeof key!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key))
  bad(400,'بيانات العملية غير صحيحة.');
 const fingerprint=createHash('sha256').update(JSON.stringify([kind,input])).digest('hex');
 return db.transaction('command',async({all,run})=>{
  const row=(await all('SELECT rev,state,writes FROM distribution_pilot WHERE id=1 FOR UPDATE'))[0];
  const writes=row?.writes??{};
  if(Object.hasOwn(writes,key)){
   if(writes[key]!==fingerprint)bad(409,'مفتاح العملية مرتبط بحركة أخرى.');
   return {...doc(row),replayed:true};
  }
  if(rev!==(row?.rev??0))bad(409,'اتسجل تعديل من جهاز تاني. راجع البيانات الجديدة قبل إعادة المحاولة.');
  if(rev>=600)bad(409,'وصلت المعاينة للحد التجريبي. ما تسجلش بيانات تشغيل فعلية.');
  let state;
  try{state=transact(row?.state??previewSeed(),kind,input);}catch(e){bad(400,e.message);}
  state.activity[0].actor=user.login;
  writes[key]=fingerprint;
  if(row)await run('UPDATE distribution_pilot SET rev=?,state=?::jsonb,writes=?::jsonb WHERE id=1',rev+1,JSON.stringify(state),JSON.stringify(writes));
  else await run('INSERT INTO distribution_pilot(id,rev,state,writes) VALUES(1,?,?::jsonb,?::jsonb)',rev+1,JSON.stringify(state),JSON.stringify(writes));
  return {rev:rev+1,state};
 });
}
