
import {EV} from './constants.js';
import {db,cur,L} from './store.js';
import {today,money,toast,r2,fm,pad} from './utils.js';

export function sumsPred(fn){
 const m={};
 for(const e of db.entries){
  if(!fn(e))continue;
  for(const l of e.lines){
   const o=m[l.acc]||(m[l.acc]={dr:0,cr:0});
   o.dr+=l.dr;o.cr+=l.cr;
  }
 }
 return m;
}
export const sumsRange=(f,t)=>sumsPred(e=>(!f||e.date>=f)&&(!t||e.date<=t));
export const dc=(m,c)=>{const o=m[c];return o?r2(o.dr-o.cr):0};
export const cd=(m,c)=>{const o=m[c];return o?r2(o.cr-o.dr):0};
export const bl=(m,c)=>{const a=AC(c);return a&&a.s==='cr'?cd(m,c):dc(m,c)};
export const netInc=m=>r2(db.accounts.filter(a=>a.t==='revenue'||a.t==='expense').reduce((s,a)=>s+cd(m,a.c),0));
export function partyBal(acc,party){
 let b=0;
 for(const e of db.entries)for(const l of e.lines)if(l.acc===acc&&l.party===party)b+=l.dr-l.cr;
 return r2(b);
}

export function postEntry(type,d,extra){
 const lines=d.lines.filter(l=>(l.dr||0)||(l.cr||0)).map(l=>({acc:l.acc,dr:r2(l.dr||0),cr:r2(l.cr||0),party:l.party||''}));
 const dr=r2(lines.reduce((s,l)=>s+l.dr,0)),cr=r2(lines.reduce((s,l)=>s+l.cr,0));
 if(dr!==cr||dr<=0)throw new Error('القيد غير متوازن أو بدون قيمة');
 const c=db.counters;c.je++;c[type]=(c[type]||0)+1;
 const e=Object.assign({
  id:c.je,no:c.je,ref:((EV[type]||{}).pf||'JV')+'-'+pad(c[type],5),
  type,date:d.date,desc:d.desc,lines,items:d.items||null,party:d.party||'',
  sum:d.sum||null,user:cur.name,ts:Date.now(),reversed:false,reversalOf:null
 },extra||{});
 db.entries.push(e);
 L('تسجيل '+((EV[type]||{}).t||'قيد')+' رقم '+e.ref+' بقيمة '+money(dr));
 return e;
}

export function reverseEntry(id,canAccess,afterReverse){
 if(!canAccess||!canAccess('reverse'))return;
 const o=db.entries.find(x=>x.id===id);if(!o||o.reversed||o.reversalOf)return;
 const why=prompt('سبب إلغاء هذا القيد؟ (سيُسجَّل قيد عكسي ولا يُحذف الأصل)');if(!why||!why.trim())return;
 const e=postEntry(o.type,{
  date:today(),
  desc:'عكس القيد رقم '+o.no+' ('+o.ref+') - '+why.trim(),
  lines:o.lines.map(l=>({acc:l.acc,dr:l.cr,cr:l.dr,party:l.party}))
 },{reversalOf:o.id});
 o.reversed=true;
 L('إلغاء القيد رقم '+o.no+' بقيد عكسي رقم '+e.no+' - '+why.trim());
 toast('تم إلغاء القيد بقيد عكسي رقم '+e.no);
 if(afterReverse)afterReverse();
}

export function negCheck(lines){
 const m=sumsPred(()=>true),out=[];
 [['1000','الخزنة'],['1010','البنك'],['1200','المخزون']].forEach(([c,n])=>{
  let d=0;lines.forEach(l=>{if(l.acc===c)d+=l.dr-l.cr});
  if(d<0){const nb=r2(dc(m,c)+d);if(nb<0)out.push('تنبيه: رصيد '+n+' سيصبح سالباً ('+fm(nb)+').')}
 });
 lines.forEach(l=>{
  if(l.party&&l.acc==='1100'&&l.cr>0){const b=partyBal('1100',l.party);if(l.cr>b)out.push('تنبيه: المبلغ أكبر من رصيد العميل "'+l.party+'" ('+fm(b)+').')}
  if(l.party&&l.acc==='2000'&&l.dr>0){const b=-partyBal('2000',l.party);if(l.dr>b)out.push('تنبيه: المبلغ أكبر من المستحق للمورد "'+l.party+'" ('+fm(b)+').')}
 });
 return out;
}

export const AC=c=>db.accounts.find(a=>a.c===c);
export const AN=c=>{const a=AC(c);return a?a.c+' - '+a.n:c};

/* ========== الدخول والجلسة ========== */
