import {empty,fail} from './core.mjs';
import {assertAdministrationTransition} from './administration.mjs';
import {assertState} from './invariants.mjs';

// No database or network dependency: this adapter is the only local
// persistence boundary. A later authenticated backend can implement the
// same read/transaction contract without moving financial rules into UI.
export function createLocalLedgerRepository({storage,locks,key='ledge-customer-accounts-v1'}) {
 const read=()=>{const raw=storage.getItem(key);return raw?assertState(JSON.parse(raw)):empty()};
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
    const serialized=JSON.stringify(next);
    try {
      storage.setItem(key,serialized);
      if(storage.getItem(key)!==serialized)throw Error('readback mismatch');
    } catch {
      // A write error can be ambiguous. Do not replay the operation or
      // present success; force a reload/review of the actual saved state.
      const err=Error('تعذر تأكيد الحفظ المحلي. أعد فتح النظام وراجع السجل قبل تكرار العملية.');
      err.code='STORAGE_OUTCOME_UNCONFIRMED';throw err;
    }
    return next;
  });
 };
 return {read,transact,key};
}
