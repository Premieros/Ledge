const form=document.querySelector('#activate'), status=document.querySelector('#status');
const fields=new URLSearchParams(location.hash.slice(1)), role=fields.get('role'), invite=fields.get('invite');
history.replaceState(null,'',location.pathname);
const allowed=['manager','register','kitchen'];
if(!allowed.includes(role)||!invite){form.hidden=true;status.textContent='افتح الرابط الكامل المرسل إليك لتفعيل الحساب.';}
form.addEventListener('submit',async e=>{
 e.preventDefault();
 const button=form.querySelector('button');button.disabled=true;
 try{
  const r=await fetch('/api/setup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({role,invite,password:document.querySelector('#password').value})});
  const data=await r.json();
  if(!r.ok){status.textContent=r.status===409?'الحساب مفعّل بالفعل.':'تعذر تفعيل الحساب. تأكد من رابط الدعوة أو اطلب رابطًا جديدًا.';return;}
  form.reset();form.hidden=true;
  status.textContent='تم التفعيل. اسم المستخدم: '+data.login;
 }catch{status.textContent='تعذر الاتصال. حاول مرة أخرى.';}finally{button.disabled=false;}
});
