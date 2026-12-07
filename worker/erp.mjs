import {BadRequest} from '../server/kitchen-store.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const date=/^\d{4}-\d{2}-\d{2}$/;
const warehouseActions=new Set(['transfer_ship','transfer_receive','van_load','van_return']);
const openingActions=new Set(['opening_submit','opening_approve','opening_reject']);
const actions=new Set(['invoice','collect','remit','expense','discount_policy',...openingActions,...warehouseActions]);
const reportFns=Object.freeze({sales:'sales_report',stock:'stock_report',finance:'finance_report'});
function invalid(){return new BadRequest(400,'بيانات حركة ERP غير صحيحة.');}
function map(error){
 if(error instanceof BadRequest)return error;
 if(error.constraint==='opening_second_manager')return new BadRequest(403,'الاعتماد لازم يكون من مدير آخر في نفس الفرع.');
 if(error.constraint==='opening_preview')return new BadRequest(409,'الأرصدة غير جاهزة أو اتغيّرت بعد المعاينة. راجع التشغيلات والحركة قبل إرسال ملف جديد.');
 if(error.constraint==='opening_decided')return new BadRequest(409,'الطلب اتراجع بالفعل. حدّث قائمة الطلبات.');
 if(error.constraint==='opening_queue')return new BadRequest(409,'راجع الطلبات المفتوحة قبل إرسال دفعة إضافية.');
 if(error.code==='42501')return new BadRequest(403,'الصلاحية غير متاحة في الفرع المحدد.');
 if(error.constraint==='invoice_discount_limit')return new BadRequest(409,'نسبة الخصم أعلى من الحد المسموح للفرع. افتح إعدادات الفرع أو عدّل الخصم.');
 if(error.constraint==='expense_treasury_funds')return new BadRequest(409,'المصروف أكبر من النقد المسجّل في خزينة الفرع.');
 if(error.constraint==='transfer_remaining')return new BadRequest(409,'الكمية أكبر من المتبقي في إذن الصرف.');
 if(error.constraint==='transfer_source_id_reference_lot_id_key')return new BadRequest(409,'رقم الإذن مستخدم لنفس التشغيلة في المخزن المرسل.');
 if(error.code==='23505')return new BadRequest(409,'مفتاح الحركة مستخدم لبيانات مختلفة.');
 if(error.code==='23514')return new BadRequest(409,'الكمية المتاحة أو المديونية أو عهدة النقد لا تسمح بالحركة.');
 if(/^22/.test(error.code||''))return invalid();
 return error;
}
export async function erp(db,user,method,params,body){
 if(!user?.login)throw new BadRequest(401,'سجّل الدخول أولًا.');
 try{
  if(method==='POST'){
   if(!body||!uuid.test(body.branch)||!uuid.test(body.key)||!actions.has(body.action)||!body.input||typeof body.input!=='object'||Array.isArray(body.input))throw invalid();
   // Never use a login or role from the supplied JSON.
   if(openingActions.has(body.action))return await db.transaction('erp',async({all})=>(await all('SELECT ledge_erp.post_opening(?,?::uuid,?::uuid,?,?::jsonb) AS result',user.login,body.branch,body.key,body.action,JSON.stringify(body.input)))[0].result);
   if(body.action==='discount_policy')return await db.transaction('erp',async({all})=>(await all('SELECT ledge_erp.set_discount_policy(?,?::uuid,?::uuid,?::jsonb) AS result',user.login,body.branch,body.key,JSON.stringify(body.input)))[0].result);
   if(body.action==='expense') return await db.transaction('erp',async({all})=>(await all('SELECT ledge_erp.post_expense(?,?::uuid,?::uuid,?::jsonb) AS result',user.login,body.branch,body.key,JSON.stringify(body.input)))[0].result);
   const fn=warehouseActions.has(body.action)?'post_warehouse':'post';
   return await db.transaction('erp',async({all})=>(await all('SELECT ledge_erp.'+fn+'(?,?::uuid,?::uuid,?,?::jsonb) AS result',user.login,body.branch,body.key,body.action,JSON.stringify(body.input)))[0].result);
  }
  const branch=params.get('branch'),from=params.get('from'),through=params.get('through');
  if(!uuid.test(branch)||!date.test(from)||!date.test(through))throw invalid();
  return await db.transaction('snapshot',async({all})=>(await all('SELECT ledge_erp.branch_summary(?,?::uuid,?::date,?::date) AS result',user.login,branch,from,through))[0].result);
 }catch(error){throw map(error);}
}

export async function erpWorkspace(db,user,branch){
 if(branch!=null&&!uuid.test(branch))throw invalid();
 try{return await db.transaction('snapshot',async({all})=>{
  const result=(await all("SELECT ledge_erp.workspace(?,?::uuid)||jsonb_build_object('reportBranches',ledge_erp.report_options(?)) AS result",user.login,branch,user.login))[0].result;
  if(result.role==='manager'||result.role==='rep')Object.assign(result,(await all('SELECT ledge_erp.discount_policy(?,?::uuid) AS result',user.login,branch))[0].result);
  return result;
 });}
 catch(error){throw map(error);}
}
export async function openingReview(db,user,data){
 if(!data||!uuid.test(data.branch)||!Array.isArray(data.rows)||data.rows.length<1||data.rows.length>100)throw invalid();
 try{return await db.transaction('snapshot',async({all})=>(await all('SELECT ledge_erp.review_opening(?,?::uuid,?::jsonb) AS result',user.login,data.branch,JSON.stringify(data.rows)))[0].result);}
 catch(error){throw map(error);}
}

export async function erpWarehouse(db,user,branch){
 if(!uuid.test(branch))throw invalid();
 try{return await db.transaction('snapshot',async({all})=>(await all('SELECT ledge_erp.warehouse(?,?::uuid)||ledge_erp.transfers(?,?::uuid) AS result',user.login,branch,user.login,branch))[0].result);}
 catch(error){throw map(error);}
}

export async function erpReport(db,user,section,params){
 const branch=params.get('branch')||null,from=params.get('from'),through=params.get('through');
 if(!Object.hasOwn(reportFns,section)||(branch&&!uuid.test(branch))||!date.test(from)||!date.test(through))throw new BadRequest(400,'اختار قسمًا وفترة صالحة للتقرير.');
 const fn=reportFns[section];
 try{return await db.transaction('snapshot',async({all})=>(await all('SELECT ledge_erp.'+fn+'(?,?::uuid,?::date,?::date) AS result',user.login,branch,from,through))[0].result);}
 catch(error){if(/^22/.test(error.code||''))throw new BadRequest(400,'اختار فترة صحيحة من سنة بحد أقصى.');throw map(error);}
}

export async function erpAccountStatement(db,user,params){
 const branch=params.get('branch'),account=params.get('account'),from=params.get('from'),through=params.get('through'), offset=params.get('offset')||'0';
 if(!uuid.test(branch)||!uuid.test(account)||!date.test(from)||!date.test(through)||!/^\d{1,7}$/.test(offset))throw new BadRequest(400,'اختار حسابًا وفترة صالحة.');
 try{return await db.transaction('snapshot',async({all})=>(await all('SELECT ledge_erp.finance_account_statement(?,?::uuid,?::uuid,?::date,?::date,?::int) AS result',user.login,branch,account,from,through,Number(offset)))[0].result);}
 catch(error){if(/^22/.test(error.code||''))throw new BadRequest(400,'الحساب أو الفترة غير صالحين في الفرع المحدد.');throw map(error);}
}

export async function erpOpeningBatches(db,user,params){
 const branch=params.get('branch'),batch=params.get('batch')||null;
 if(!uuid.test(branch)||(batch&&!uuid.test(batch)))throw invalid();
 try{return await db.transaction('snapshot',async({all})=>(await all('SELECT ledge_erp.opening_batches(?,?::uuid,?::uuid) AS result',user.login,branch,batch))[0].result);}
 catch(error){throw map(error);}
}
