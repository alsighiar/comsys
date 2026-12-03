import {KEY,ACC} from './constants.js';
import {APP_CONFIG} from './config.js';
import {H,today,toast} from './utils.js';

export let db,cur=null;

function seed(){
 return{
  v:2,
  settings:{store:'شركة دهانات',vat:14,cur:'جنيه مصري',costPct:0},
  users:[{
   id:1,
   username:APP_CONFIG.defaultAdmin.username,
   name:APP_CONFIG.defaultAdmin.name,
   hash:H(APP_CONFIG.defaultAdmin.password),
   role:'admin',
   active:true,
   main:true
  }],
  accounts:JSON.parse(JSON.stringify(ACC)),
  entries:[],
  log:[],
  counters:{je:0},
  nextUser:2
 };
}

export function load(){
 try{db=JSON.parse(localStorage.getItem(KEY))}catch(e){db=null}
 if(!db||!db.users||!Array.isArray(db.users)||db.users.length===0){
  db=seed();
  save();
 }
 db.settings=Object.assign({store:'شركة دهانات',vat:14,cur:'جنيه مصري',costPct:0},db.settings||{});
 db.accounts=Array.isArray(db.accounts)&&db.accounts.length?db.accounts:JSON.parse(JSON.stringify(ACC));
 db.entries=Array.isArray(db.entries)?db.entries:[];
 db.log=Array.isArray(db.log)?db.log:[];
 db.counters=Object.assign({je:0},db.counters||{});
 db.nextUser=db.nextUser||(db.users.reduce((m,u)=>Math.max(m,u.id||0),1)+1);
}

export function save(){
 try{localStorage.setItem(KEY,JSON.stringify(db))}catch(e){toast('تعذر حفظ البيانات في المتصفح','err')}
}

export function L(a){
 if(!db||!Array.isArray(db.log))return;
 db.log.unshift({ts:Date.now(),user:cur?cur.name+' ('+cur.username+')':'—',a});
 if(db.log.length>3000)db.log.length=3000;
 save();
}

export function setCurrentUser(user){cur=user}

export function exportBackup(){
 const blob=new Blob([JSON.stringify(db,null,2)],{type:'application/json'});
 const a=document.createElement('a');
 a.href=URL.createObjectURL(blob);
 a.download='paints-accounting-backup-'+today()+'.json';
 a.click();
 URL.revokeObjectURL(a.href);
 L('تصدير نسخة احتياطية');
}

export function importBackup(ev,onRestore){
 const f=ev.target.files&&ev.target.files[0];if(!f)return;
 const rd=new FileReader();
 rd.onload=()=>{
  try{
   const parsed=JSON.parse(rd.result);
   if(!parsed||!Array.isArray(parsed.users)||!Array.isArray(parsed.accounts))throw new Error('ملف غير صالح');
   db=parsed;load();save();L('استعادة نسخة احتياطية من ملف');
   toast('تمت استعادة النسخة الاحتياطية بنجاح');
   if(onRestore)onRestore();
  }catch(e){toast('تعذر قراءة ملف النسخة الاحتياطية','err')}
 };
 rd.readAsText(f);
 ev.target.value='';
}
