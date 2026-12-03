import {ROLES} from './constants.js';
import {db,cur,load,exportBackup,importBackup} from './store.js';
import {$,esc,closeModal,printDoc} from './utils.js';
import {can,doLogin,changePw,logout,savePw,resetIdle} from './auth.js';
import {reverseEntry} from './accounting.js';
import {
  viewDash,viewEntry,viewJournal,viewLedger,viewReports,viewAccounts,viewUsers,
  viewLog,viewSettings,bindEntryForm,hasNewEntry,setNewEvent,setSearch,
  setLedgerAccount,setPeriod,setReportType,setRenderCallback,startEvent,submitEntry,addItemRow,
  calcItems,addManualRow,calcManual,addUser,toggleUser,saveSettings,showVoucher
} from './views.js';

let route='dash';

function navItems(){
 const all=[
  {r:'dash',i:'fa-solid fa-chart-pie',t:'لوحة التحكم',p:'dash'},
  {r:'entry',i:'fa-solid fa-circle-plus',t:'تسجيل عملية / قيد',p:['add_sale','add_purchase','add_other','manual']},
  {r:'journal',i:'fa-solid fa-book-journal-whills',t:'دفتر اليومية',p:'journal'},
  {r:'ledger',i:'fa-solid fa-book-open',t:'الأستاذ العام',p:'ledger'},
  {r:'reports',i:'fa-solid fa-chart-column',t:'القوائم والتقارير',p:'reports'},
  {r:'accounts',i:'fa-solid fa-scale-balanced',t:'دليل الحسابات',p:'accounts'},
  {r:'users',i:'fa-solid fa-users',t:'المستخدمون والصلاحيات',p:'*'},
  {r:'log',i:'fa-solid fa-shield-halved',t:'سجل الرقابة',p:'log'},
  {r:'settings',i:'fa-solid fa-gear',t:'الإعدادات والنسخ الاحتياطي',p:'*'}
 ];
 return all.filter(x=>x.p==='*'?cur.role==='admin':can(x.p));
}

function go(nextRoute){
 route=nextRoute;
 setDrawerOpen(false);
 render(true);
}

function setDrawerOpen(open,returnFocus=false){
 const side=$('#side');
 const toggle=$('.burger');
 side.classList.toggle('open',open);
 document.body.classList.toggle('drawer-open',open);
 $('#drawer-backdrop').hidden=!open;
 toggle.setAttribute('aria-expanded',String(open));
 toggle.setAttribute('aria-label',open?'إغلاق القائمة':'فتح القائمة');
 if(returnFocus)toggle.focus();
}

function render(animate=false){
 if(!cur)return;
 $('#sname').textContent=db.settings.store||'شركة دهانات';
 $('#uinfo').textContent=cur.name+' — '+(ROLES[cur.role]?ROLES[cur.role].n:cur.role);
 const items=navItems();
 $('#nav').innerHTML=items.map(x=>`<a href="#${x.r}" data-route="${x.r}" class="${x.r===route?'on':''}"><i class="${x.i}" aria-hidden="true"></i><span>${esc(x.t)}</span></a>`).join('');
 const curItem=items.find(x=>x.r===route)||{t:'النظام المحاسبي'};
 $('#ptitle').textContent=curItem.t;
 const main=$('#main');
 if(route==='dash')main.innerHTML=viewDash();
 else if(route==='entry')main.innerHTML=viewEntry();
 else if(route==='journal')main.innerHTML=viewJournal();
 else if(route==='ledger')main.innerHTML=viewLedger();
 else if(route==='reports')main.innerHTML=viewReports();
 else if(route==='accounts')main.innerHTML=viewAccounts();
 else if(route==='users')main.innerHTML=viewUsers();
 else if(route==='log')main.innerHTML=viewLog();
 else if(route==='settings')main.innerHTML=viewSettings();
 if(route==='entry'&&hasNewEntry())bindEntryForm();
 if(animate){main.classList.remove('route-enter');void main.offsetWidth;main.classList.add('route-enter')}
 else main.classList.remove('route-enter');
}

function afterLogin(){
 const menu=navItems();
 if(!menu.some(x=>x.r===route))route=menu[0]?menu[0].r:'journal';
 render(true);
}

function onSubmit(event){
 const form=event.target.closest('form[data-action]');
 if(!form)return;
 event.preventDefault();
 const actions={
  login:()=>doLogin(event,afterLogin),
  'save-password':()=>savePw(event),
  'submit-entry':()=>submitEntry(event),
  'add-user':()=>addUser(event),
  'save-settings':()=>saveSettings(event)
 };
 const handler=actions[form.dataset.action];
 if(handler)handler();
}

function onClick(event){
 const routeLink=event.target.closest('[data-route]');
 if(routeLink){event.preventDefault();go(routeLink.dataset.route);return}
 const action=event.target.closest('[data-action]');
 if(action){
  const actions={
   'toggle-menu':()=>setDrawerOpen(!$('#side').classList.contains('open')),
   'close-menu':()=>setDrawerOpen(false,true),
   'change-password':()=>changePw(),
   logout:()=>{setDrawerOpen(false);logout()},
   'close-modal':()=>closeModal(),
   'new-entry':()=>{setNewEvent(null);go('entry')},
   'view-voucher':()=>showVoucher(Number(action.dataset.entryId)),
   'start-event':()=>startEvent(action.dataset.event),
   'clear-event':()=>{setNewEvent(null);render()},
   'add-manual-row':()=>addManualRow(),
   'add-item-row':()=>addItemRow(),
   'remove-manual-row':()=>{action.closest('tr').remove();calcManual()},
   'remove-item':()=>{action.closest('tr').remove();calcItems()},
   'clear-search':()=>{setSearch('');render()},
   'reverse-entry':()=>reverseEntry(Number(action.dataset.entryId),can,render),
   report:()=>{setReportType(action.dataset.report);render()},
   'print-report':()=>printDoc(false),
   'toggle-user':()=>toggleUser(Number(action.dataset.userId)),
   'export-backup':()=>exportBackup(),
   'print-voucher':()=>printDoc(true)
  };
  const handler=actions[action.dataset.action];
  if(handler)handler();
 }
 if(event.target===$('#mbg'))closeModal();
 const side=$('#side');
 if(side.classList.contains('open')&&!side.contains(event.target)&&(!action||action.dataset.action!=='toggle-menu'))setDrawerOpen(false);
}

document.addEventListener('submit',onSubmit);
document.addEventListener('click',onClick);
document.addEventListener('change',event=>{
 if(event.target.matches('[data-action="toggle-password"]'))$('#lp').type=event.target.checked?'text':'password';
 else if(event.target.matches('[data-action="ledger-account"]')){setLedgerAccount(event.target.value);render()}
 else if(event.target.matches('[data-action="set-period"]')){setPeriod(event.target.dataset.period,event.target.value);render()}
 else if(event.target.matches('[data-action="import-backup"]'))importBackup(event,render);
});
document.addEventListener('keydown',event=>{
 if(event.key==='Escape'&&$('#side').classList.contains('open'))setDrawerOpen(false,true);
});
window.addEventListener('resize',()=>{
 if(window.innerWidth>850&&$('#side').classList.contains('open'))setDrawerOpen(false);
});
document.addEventListener('input',event=>{
 if(event.target.matches('[data-action="search-journal"]')){setSearch(event.target.value);render()}
});
['click','keydown','mousemove','scroll'].forEach(eventName=>document.addEventListener(eventName,resetIdle,{passive:true}));

setRenderCallback(render);
load();
$('#lstore').textContent=db.settings.store||'شركة دهانات';
