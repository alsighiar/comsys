import {ROLES} from './constants.js';
import {db,cur,setCurrentUser,load,save,L} from './store.js';
import {$,norm,H,toast,openModal,closeModal} from './utils.js';

let idleT;
const getLock=()=>{try{return JSON.parse(localStorage.getItem('paints_lock'))||{n:0,until:0}}catch(e){return{n:0,until:0}}};
const setLock=o=>{try{localStorage.setItem('paints_lock',JSON.stringify(o))}catch(e){}};
function showErr(m){const e=$('#lerr');e.textContent=m;e.hidden=false}

export const can=p=>{
 if(!cur)return false;
 const r=ROLES[cur.role];
 if(!r)return false;
 if(r.p.includes('*'))return true;
 return[].concat(p).some(x=>r.p.includes(x));
};

export function doLogin(ev,onStarted){
 ev.preventDefault();$('#lerr').hidden=true;
 load();
 const lk=getLock();
 if(lk.until>Date.now()){
  showErr('تم إيقاف المحاولات مؤقتاً. حاول بعد '+Math.ceil((lk.until-Date.now())/1000)+' ثانية.');
  return;
 }
 const un=norm($('#lu').value),pw=$('#lp').value;
 const u=db.users.find(x=>norm(x.username)===un);
 if(u&&u.hash===H(pw)){
  if(!u.active){showErr('هذا الحساب موقوف. تواصل مع مدير النظام.');return}
  setLock({n:0,until:0});
  startSession(u,onStarted);
 }else{
  let n=(lk.n||0)+1,until=0;if(n>=5){until=Date.now()+60000;n=0}
  setLock({n,until});setCurrentUser(null);L('محاولة دخول فاشلة باسم: '+un);
  showErr(until?'تكررت المحاولات الخاطئة. تم الإيقاف لمدة دقيقة.':'اسم المستخدم أو كلمة السر غير صحيحة.');
 }
}

function startSession(u,onStarted){
 setCurrentUser(u);
 $('#login').hidden=true;
 $('#app').hidden=false;
 $('#sname').textContent=db.settings.store||'شركة دهانات';
 $('#uinfo').textContent=u.name+' — '+(ROLES[u.role]?ROLES[u.role].n:u.role);
 L('تسجيل دخول ناجح');
 resetIdle();
 if(onStarted)onStarted();
}

export function logout(){
 if(cur)L('تسجيل خروج');
 setCurrentUser(null);
 clearTimeout(idleT);
 $('#app').hidden=true;
 $('#login').hidden=false;
 $('#lu').value='';
 $('#lp').value='';
 $('#lerr').hidden=true;
 $('#lstore').textContent=(db&&db.settings&&db.settings.store)||'شركة دهانات';
}

export function resetIdle(){
 clearTimeout(idleT);
 if(!cur)return;
 idleT=setTimeout(()=>{toast('انتهت الجلسة لعدم النشاط');logout()},30*60*1000);
}
export function changePw(){
 if(!cur)return;
 openModal(`
  <h3>تغيير كلمة السر</h3>
  <form data-action="save-password">
   <div class="f"><label>كلمة السر الحالية</label><input type="password" id="pw_old" required></div>
   <div class="f"><label>كلمة السر الجديدة</label><input type="password" id="pw_new" required minlength="6"></div>
   <div class="f"><label>تأكيد كلمة السر الجديدة</label><input type="password" id="pw_cnf" required minlength="6"></div>
   <div style="display:flex;gap:8px;justify-content:flex-end">
    <button type="button" class="btn" data-action="close-modal">إلغاء</button>
    <button class="btn pri">حفظ كلمة السر</button>
   </div>
  </form>
 `);
}

export function savePw(ev){
 ev.preventDefault();
 const o=$('#pw_old').value,n=$('#pw_new').value,c=$('#pw_cnf').value;
 if(H(o)!==cur.hash){toast('كلمة السر الحالية غير صحيحة','err');return}
 if(n!==c){toast('تأكيد كلمة السر غير متطابق','err');return}
 const u=db.users.find(x=>x.id===cur.id);
 u.hash=H(n);cur.hash=u.hash;
 L('تغيير كلمة السر');save();closeModal();toast('تم تحديث كلمة السر بنجاح');
}

/* ========== القوائم والتنقل ========== */
