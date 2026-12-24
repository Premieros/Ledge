import {empty,fail} from './core.mjs';
import {assertAdministrationTransition} from './administration.mjs';
import {assertState} from './invariants.mjs';

// No database or network dependency: this adapter is the only local
// persistence boundary. A later authenticated backend can implement the
// same read/transaction contract without moving financial rules into UI.
export function createLocalLedgerRepository({storage,locks,key='ledge-customer-accounts-v1'}) {
 // Storage envelope v3 is deliberately incompatible with the previous
 // browser writer, which rejects any schema other than 1 BEFORE writing.
 // Keep the domain and downloadable workbook schema 1: only the local
 // persistence representation changes. Never move the storage key.
 const format=3;
 const read=()=>{const raw=storage.getItem(key);if(!raw)return empty();const parsed=JSON.parse(raw);return [2,format].includes(parsed?.schema)?assertState({...parsed,schema:1}):assertState(parsed)};
 const write=next=>{
  const serialized=JSON.stringify({...next,schema:format});
  try {
   storage.setItem(key,serialized);
   if(storage.getItem(key)!==serialized)throw Error('readback mismatch');
  }catch{
   const err=Error('تعذر تأكيد الحفظ المحلي. أعد فتح النظام وراجع السجل قبل تكرار العملية.');
   err.code='STORAGE_OUTCOME_UNCONFIRMED';throw err;
  }
 };
 // Fence already-open legacy tabs under the exact same lock used by those
 // versions. Never delete or copy data to another key; verify before save.
 const upgrade=async()=>{
  if(!locks?.request)fail('هذا المتصفح لا يدعم الحفظ الآمن بين النوافذ.');
  return locks.request(key,async()=>{
   const raw=storage.getItem(key);if(raw===null)return empty();
   const live=read();
   if(JSON.parse(raw).schema!==format)write(live);
   return live;
  });
 };
 const transact=async(expectedRevision,operation)=>{
  if(!locks?.request) fail('هذا المتصفح لا يدعم الحفظ الآمن بين النوافذ. افتح النظام في Chrome أو Edge حديث.');
  return locks.request(key,async()=>{
    const live=read();
    if(live.revision!==expectedRevision){
      const err=Error('تغيرت البيانات في نافذة أخرى. راجع العملية قبل الحفظ مجدداً.');
      err.code='REVISION_CHANGED';err.current=live;throw err;
    }
    const next=structuredClone(live);
    const output=operation(next);
    if(output && typeof output.then==='function')fail('عملية غير متزامنة غير مدعومة داخل الحفظ المحلي.');
    assertAdministrationTransition(live,next);
    assertState(next);
    next.revision=live.revision+1;
    write(next);
    return next;
  });
 };
 return {read,transact,upgrade,key};
}
