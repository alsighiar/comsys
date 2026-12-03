import {CASH,CF,EV,GROUPS,ROLES,TYPES} from './constants.js';
import {db,cur,L,save} from './store.js';
import {can} from './auth.js';
import {sumsPred,sumsRange,dc,cd,bl,netInc,partyBal,postEntry,negCheck,AN} from './accounting.js';
import {$,esc,r2,money,fm,num,H,today,fd,toast,openModal,closeModal,printDoc} from './utils.js';

let NEWT=null,Q='',LA='1000',FT='is';
const F={from:today().slice(0,4)+'-01-01',to:today()};
let requestRender=()=>{};
export const setRenderCallback=callback=>{requestRender=callback};
export const hasNewEntry=()=>!!NEWT;
export const setNewEvent=value=>{NEWT=value};
export const setSearch=value=>{Q=value};
export const setLedgerAccount=value=>{LA=value};
export const setPeriod=(key,value)=>{F[key]=value};
export const setReportType=value=>{FT=value};

export function viewDash(){
 const all=sumsPred(()=>true);
 const cashAll=r2(dc(all,'1000')+dc(all,'1010'));
 const revAll=r2(cd(all,'4000')-dc(all,'4100')+cd(all,'4200'));
 const expAll=r2(db.accounts.filter(a=>a.t==='expense').reduce((s,a)=>s+dc(all,a.c),0));
 const invAll=dc(all,'1200');
 const arAll=dc(all,'1100');
 const apAll=cd(all,'2000');
 const recent=db.entries.slice(-8).reverse();
 return `
  <div class="grid">
   <div class="kpi"><span class="kpi-icon"><i class="fa-solid fa-wallet" aria-hidden="true"></i></span><small>النقدية (خزنة + بنك)</small><b>${fm(cashAll)}</b><small>${esc(db.settings.cur)}</small></div>
   <div class="kpi"><span class="kpi-icon"><i class="fa-solid fa-boxes-stacked" aria-hidden="true"></i></span><small>مخزون الدهانات والخامات</small><b>${fm(invAll)}</b><small>حساب 1200</small></div>
   <div class="kpi"><span class="kpi-icon"><i class="fa-solid fa-hand-holding-dollar" aria-hidden="true"></i></span><small>مستحقات على العملاء</small><b>${fm(arAll)}</b><small>حساب 1100</small></div>
   <div class="kpi"><span class="kpi-icon"><i class="fa-solid fa-file-invoice-dollar" aria-hidden="true"></i></span><small>مستحقات للموردين</small><b>${fm(apAll)}</b><small>حساب 2000</small></div>
   <div class="kpi"><span class="kpi-icon"><i class="fa-solid fa-chart-line" aria-hidden="true"></i></span><small>صافي الإيرادات</small><b>${fm(revAll)}</b><small>المصروفات: ${fm(expAll)}</small></div>
  </div>
  <div class="card" style="margin-top:16px">
   <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
    <h3>أحدث القيود المسجلة</h3>
    ${can(['add_sale','add_purchase','add_other','manual'])?`<button class="btn pri sm" data-action="new-entry"><i class="fa-solid fa-plus" aria-hidden="true"></i> تسجيل عملية جديدة</button>`:''}
   </div>
   <div class="tw">
    <table class="t">
     <thead><tr><th>رقم</th><th>المرجع</th><th>التاريخ</th><th>النوع</th><th>البيان</th><th class="num">القيمة</th><th>الحالة</th><th>عرض</th></tr></thead>
     <tbody>
      ${recent.length?recent.map(e=>{
       const tot=e.lines.reduce((s,l)=>s+l.dr,0);
       return `<tr class="${e.reversed?'rev':''}">
        <td>${e.no}</td><td>${esc(e.ref)}</td><td>${fd(e.date)}</td>
        <td>${esc((EV[e.type]||{}).t||e.type)}</td><td>${esc(e.desc)}</td>
        <td class="num">${money(tot)}</td>
        <td>${e.reversed?'<span class="bd no">ملغى بعكسي</span>':(e.reversalOf?'<span class="bd wn">قيد عكسي</span>':'<span class="bd ok">معتمد</span>')}</td>
        <td><button class="btn sec sm" data-action="view-voucher" data-entry-id="${e.id}">مستند</button></td>
       </tr>`;
      }).join(''):`<tr><td colspan="8" class="mu" style="text-align:center">لا توجد قيود مسجلة بعد.</td></tr>`}
     </tbody>
    </table>
   </div>
  </div>
 `;
}

/* ========== تسجيل عملية / قيد ========== */
export function viewEntry(){
 if(!NEWT){
  const allowedGroups=GROUPS.map(([g,list])=>[g,list.filter(k=>EV[k]&&can(EV[k].p))]).filter(([,list])=>list.length);
  return allowedGroups.map(([g,list])=>`
   <div class="card">
    <h3>${esc(g)}</h3>
    <div class="evgrid">
     ${list.map(k=>{const v=EV[k];return`<button class="evb" data-action="start-event" data-event="${k}"><i class="${v.i}" aria-hidden="true"></i><span><b>${esc(v.t)}</b><small>${esc(v.d)}</small></span></button>`}).join('')}
    </div>
   </div>
  `).join('')||`<div class="card"><p class="mu">لا توجد صلاحيات لتسجيل عمليات على هذا الحساب.</p></div>`;
 }
 const v=EV[NEWT];
 const accOpts=db.accounts.map(a=>`<option value="${a.c}">${esc(a.c+' - '+a.n)}</option>`).join('');
 const payOpts=`<option value="1000">الخزنة (نقداً)</option><option value="1010">البنك (تحويل/شيك)</option><option value="1100">آجل على العميل (ذمم مدينة)</option>`;
 const purPayOpts=`<option value="1000">الخزنة (نقداً)</option><option value="1010">البنك (تحويل/شيك)</option><option value="2000">آجل على المورد (ذمم دائنة)</option>`;

 if(NEWT==='manual'){
  return `
   <div class="card">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
     <h3><i class="${v.i}" aria-hidden="true"></i> ${esc(v.t)}</h3>
     <button class="btn sec sm" data-action="clear-event"><i class="fa-solid fa-arrow-right" aria-hidden="true"></i> تغيير نوع القيد</button>
    </div>
    <form id="eform" data-action="submit-entry">
     <div class="frm2">
      <div class="f"><label>التاريخ</label><input type="date" id="edate" value="${today()}" required></div>
      <div class="f"><label>البيان / الوصف</label><input id="edesc" required placeholder="مثال: تسوية أو قيد افتتاحي"></div>
     </div>
     <div class="tw">
      <table class="t" id="mlines">
       <thead><tr><th>الحساب</th><th>الطرف (عميل/مورد)</th><th>مدين</th><th>دائن</th><th>حذف</th></tr></thead>
       <tbody></tbody>
       <tfoot><tr><td colspan="2">الإجمالي</td><td class="num" id="mdr">0.00</td><td class="num" id="mcr">0.00</td><td></td></tr></tfoot>
      </table>
     </div>
     <div style="margin:10px 0"><button type="button" class="btn sec sm" data-action="add-manual-row"><i class="fa-solid fa-plus" aria-hidden="true"></i> إضافة سطر</button></div>
     <div id="ealerts"></div>
     <button class="btn pri">اعتماد وترحيل القيد</button>
    </form>
   </div>
  `;
 }

 return `
  <div class="card">
   <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
    <h3><i class="${v.i}" aria-hidden="true"></i> ${esc(v.t)}</h3>
    <button class="btn sec sm" data-action="clear-event"><i class="fa-solid fa-arrow-right" aria-hidden="true"></i> تغيير نوع العملية</button>
   </div>
   <p class="mu">${esc(v.d)}</p>
   <form id="eform" data-action="submit-entry">
    <div class="frm2">
     <div class="f"><label>التاريخ</label><input type="date" id="edate" value="${today()}" required></div>
     <div class="f"><label>البيان / الملاحظات</label><input id="edesc" required placeholder="مثال: بيع عبوات دهان بلاستيك / سداد مصروف"></div>
     ${['sale','sale_return','collect'].includes(NEWT)?`<div class="f"><label>اسم العميل / المقاول</label><input id="eparty" placeholder="اختياري أو مطلوب للآجل والتحصيل"></div>`:''}
     ${['purchase','purchase_return','pay_supplier'].includes(NEWT)?`<div class="f"><label>اسم المورد</label><input id="eparty" placeholder="اختياري أو مطلوب للآجل والسداد"></div>`:''}
     ${NEWT==='sale'?`<div class="f"><label>طريقة الدفع</label><select id="epay">${payOpts}</select></div>`:''}
     ${NEWT==='purchase'?`<div class="f"><label>طريقة الدفع</label><select id="epay">${purPayOpts}</select></div>`:''}
     ${NEWT==='expense'?`<div class="f"><label>بند المصروف</label><select id="eexp">${db.accounts.filter(a=>a.t==='expense').map(a=>`<option value="${a.c}">${esc(a.c+' - '+a.n)}</option>`).join('')}</select></div><div class="f"><label>طريقة الدفع</label><select id="epay"><option value="1000">الخزنة (نقداً)</option><option value="1010">البنك</option><option value="2200">مصروف مستحق</option></select></div>`:''}
     ${NEWT==='bank_transfer'?`<div class="f"><label>اتجاه التحويل</label><select id="ebdir"><option value="dep">إيداع من الخزنة إلى البنك</option><option value="wd">سحب من البنك إلى الخزنة</option></select></div>`:''}
     ${['collect','pay_supplier','capital','withdraw','loan_in','loan_out','fixed_asset','depreciation'].includes(NEWT)?`<div class="f"><label>الحساب النقدي / المقابل</label><select id="ecash"><option value="1000">الخزنة (1000)</option><option value="1010">البنك (1010)</option></select></div>`:''}
     ${v.items?`<div class="f"><label>نسبة الضريبة (%)</label><input type="number" step="0.01" id="evat" value="${db.settings.vat||0}"></div>`:''}
    </div>

    ${v.items?`
     <div class="tw">
      <table class="t" id="itbl">
       <thead><tr><th>الصنف / البند (دهانات / خامات)</th><th>الكمية</th><th>سعر الوحدة</th><th>الإجمالي</th><th>حذف</th></tr></thead>
       <tbody></tbody>
      </table>
     </div>
     <div style="margin:8px 0"><button type="button" class="btn sec sm" data-action="add-item-row"><i class="fa-solid fa-plus" aria-hidden="true"></i> إضافة صنف</button></div>
     <div class="totbox">
      <div>الصافي: <b id="tsub">0.00</b></div>
      <div>الضريبة: <b id="tvat">0.00</b></div>
      <div>الإجمالي النهائي: <b id="tgr">0.00</b></div>
     </div>
    `:`
     <div class="frm2">
      <div class="f"><label>المبلغ (${esc(db.settings.cur)})</label><input type="text" id="eamt" required placeholder="0.00"></div>
      ${NEWT==='sale_return'||NEWT==='purchase_return'?`<div class="f"><label>تسوية عبر</label><select id="eretmode"><option value="cash">الخزنة (1000)</option><option value="bank">البنك (1010)</option><option value="party">${NEWT==='sale_return'?'حساب العميل (1100)':'حساب المورد (2000)'}</option></select></div>`:''}
     </div>
    `}

    <div class="prev" id="eprev">معاينة القيد المحاسبي ستظهر هنا تلقائياً...</div>
    <div id="ealerts"></div>
    <button class="btn pri">ترحيل العملية إلى اليومية</button>
   </form>
  </div>
 `;
}

export function startEvent(k){
 NEWT=k;
 requestRender();
}

export function bindEntryForm(){
 if(NEWT==='manual'){
  addManualRow();addManualRow();
  calcManual();
  return;
 }
 if(EV[NEWT]&&EV[NEWT].items){
  addItemRow();
  calcItems();
 }
 $('#eform').addEventListener('input',()=>{
  if(NEWT==='manual')calcManual();
  else if(EV[NEWT]&&EV[NEWT].items)calcItems();
  else updateSimplePreview();
 });
 $('#eform').addEventListener('change',()=>{
  if(NEWT==='manual')calcManual();
  else if(EV[NEWT]&&EV[NEWT].items)calcItems();
  else updateSimplePreview();
 });
 if(!EV[NEWT].items)updateSimplePreview();
}

export function addItemRow(){
 const tb=$('#itbl tbody');if(!tb)return;
 const tr=document.createElement('tr');
 tr.innerHTML=`
  <td><input class="iname" placeholder="مثال: جالون دهان بلاستيك / معجون / تنر" required></td>
  <td><input class="iqty num" type="text" value="1"></td>
  <td><input class="iprc num" type="text" value="0"></td>
  <td class="num iline">0.00</td>
  <td><button type="button" class="btn dng sm" data-action="remove-item" aria-label="حذف الصنف"><i class="fa-solid fa-trash" aria-hidden="true"></i></button></td>
 `;
 tb.appendChild(tr);
 calcItems();
}

export function calcItems(){
 const tb=$('#itbl tbody');if(!tb)return;
 let sub=0;
 tb.querySelectorAll('tr').forEach(tr=>{
  const q=num(tr.querySelector('.iqty').value);
  const p=num(tr.querySelector('.iprc').value);
  const tot=r2(q*p);
  tr.querySelector('.iline').textContent=money(tot);
  sub=r2(sub+tot);
 });
 const vr=num(($('#evat')&&$('#evat').value)||0);
 const vat=r2(sub*(vr/100));
 const gr=r2(sub+vat);
 if($('#tsub'))$('#tsub').textContent=money(sub);
 if($('#tvat'))$('#tvat').textContent=money(vat);
 if($('#tgr'))$('#tgr').textContent=money(gr);
 const built=buildLinesFromForm(sub,vat,gr);
 showAlerts(built.lines);
 renderLinesPreview(built.lines);
 return {sub,vat,gr,lines:built.lines};
}

export function addManualRow(){
 const tb=$('#mlines tbody');if(!tb)return;
 const opts=db.accounts.map(a=>`<option value="${a.c}">${esc(a.c+' - '+a.n)}</option>`).join('');
 const tr=document.createElement('tr');
 tr.innerHTML=`
  <td><select class="macc">${opts}</select></td>
  <td><input class="mparty" placeholder="اختياري"></td>
  <td><input class="mdr num" type="text" value="0"></td>
  <td><input class="mcr num" type="text" value="0"></td>
  <td><button type="button" class="btn dng sm" data-action="remove-manual-row" aria-label="حذف السطر"><i class="fa-solid fa-trash" aria-hidden="true"></i></button></td>
 `;
 tb.appendChild(tr);
 tr.querySelectorAll('input,select').forEach(el=>el.addEventListener('input',calcManual));
}

export function calcManual(){
 const tb=$('#mlines tbody');if(!tb)return;
 let dr=0,cr=0;
 const lines=[];
 tb.querySelectorAll('tr').forEach(tr=>{
  const acc=tr.querySelector('.macc').value;
  const party=tr.querySelector('.mparty').value.trim();
  const d=r2(num(tr.querySelector('.mdr').value));
  const c=r2(num(tr.querySelector('.mcr').value));
  dr=r2(dr+d);cr=r2(cr+c);
  if(d||c)lines.push({acc,dr:d,cr:c,party});
 });
 $('#mdr').textContent=money(dr);
 $('#mcr').textContent=money(cr);
 showAlerts(lines);
 return lines;
}

function buildLinesFromForm(sub,vat,gr){
 const party=($('#eparty')&&$('#eparty').value.trim())||'';
 const lines=[];
 if(NEWT==='sale'){
  const pay=$('#epay').value;
  lines.push({acc:pay,dr:gr,cr:0,party:pay==='1100'?party:''});
  lines.push({acc:'4000',dr:0,cr:sub,party:''});
  if(vat>0)lines.push({acc:'2100',dr:0,cr:vat,party:''});
  const cogs=r2(sub*((db.settings.costPct||0)/100));
  if(cogs>0){
   lines.push({acc:'5000',dr:cogs,cr:0,party:''});
   lines.push({acc:'1200',dr:0,cr:cogs,party:''});
  }
 }else if(NEWT==='purchase'){
  const pay=$('#epay').value;
  lines.push({acc:'1200',dr:sub,cr:0,party:''});
  if(vat>0)lines.push({acc:'1400',dr:vat,cr:0,party:''});
  lines.push({acc:pay,dr:0,cr:gr,party:pay==='2000'?party:''});
 }
 return {lines};
}

function buildSimpleLines(){
 const amt=r2(num(($('#eamt')&&$('#eamt').value)||0));
 const party=($('#eparty')&&$('#eparty').value.trim())||'';
 const cash=($('#ecash')&&$('#ecash').value)||'1000';
 const lines=[];
 if(!amt)return lines;
 if(NEWT==='expense'){
  const exp=$('#eexp').value,pay=$('#epay').value;
  lines.push({acc:exp,dr:amt,cr:0,party:''});
  lines.push({acc:pay,dr:0,cr:amt,party:pay==='2200'?party:''});
 }else if(NEWT==='collect'){
  lines.push({acc:cash,dr:amt,cr:0,party:''});
  lines.push({acc:'1100',dr:0,cr:amt,party});
 }else if(NEWT==='pay_supplier'){
  lines.push({acc:'2000',dr:amt,cr:0,party});
  lines.push({acc:cash,dr:0,cr:amt,party:''});
 }else if(NEWT==='bank_transfer'){
  const dir=$('#ebdir').value;
  if(dir==='dep'){lines.push({acc:'1010',dr:amt,cr:0});lines.push({acc:'1000',dr:0,cr:amt});}
  else{lines.push({acc:'1000',dr:amt,cr:0});lines.push({acc:'1010',dr:0,cr:amt});}
 }else if(NEWT==='capital'){
  lines.push({acc:cash,dr:amt,cr:0});
  lines.push({acc:'3000',dr:0,cr:amt});
 }else if(NEWT==='withdraw'){
  lines.push({acc:'3100',dr:amt,cr:0});
  lines.push({acc:cash,dr:0,cr:amt});
 }else if(NEWT==='loan_in'){
  lines.push({acc:cash,dr:amt,cr:0});
  lines.push({acc:'2300',dr:0,cr:amt});
 }else if(NEWT==='loan_out'){
  lines.push({acc:'2300',dr:amt,cr:0});
  lines.push({acc:cash,dr:0,cr:amt});
 }else if(NEWT==='fixed_asset'){
  lines.push({acc:'1500',dr:amt,cr:0});
  lines.push({acc:cash,dr:0,cr:amt});
 }else if(NEWT==='depreciation'){
  lines.push({acc:'5500',dr:amt,cr:0});
  lines.push({acc:'1510',dr:0,cr:amt});
 }else if(NEWT==='shortage'){
  lines.push({acc:'5600',dr:amt,cr:0});
  lines.push({acc:'1200',dr:0,cr:amt});
 }else if(NEWT==='sale_return'){
  const mode=$('#eretmode').value;
  const crAcc=mode==='cash'?'1000':(mode==='bank'?'1010':'1100');
  lines.push({acc:'4100',dr:amt,cr:0,party});
  lines.push({acc:crAcc,dr:0,cr:amt,party:crAcc==='1100'?party:''});
 }else if(NEWT==='purchase_return'){
  const mode=$('#eretmode').value;
  const drAcc=mode==='cash'?'1000':(mode==='bank'?'1010':'2000');
  lines.push({acc:drAcc,dr:amt,cr:0,party:drAcc==='2000'?party:''});
  lines.push({acc:'1200',dr:0,cr:amt,party});
 }
 return lines;
}

function renderLinesPreview(lines){
 const box=$('#eprev');if(!box)return;
 if(!lines.length){box.innerHTML='معاينة القيد المحاسبي ستظهر هنا تلقائياً...';return}
 box.innerHTML='<b>معاينة القيد:</b><br>'+lines.map(l=>`${esc(AN(l.acc))}${l.party?' ('+esc(l.party)+')':''} — ${l.dr?'مدين: <b>'+money(l.dr)+'</b>':'دائن: <b>'+money(l.cr)+'</b>'}`).join('<br>');
}

export function updateSimplePreview(){
 const lines=buildSimpleLines();
 showAlerts(lines);
 renderLinesPreview(lines);
}

function showAlerts(lines){
 const box=$('#ealerts');if(!box)return;
 const w=negCheck(lines);
 box.innerHTML=w.length?w.map(x=>`<div class="hint">${esc(x)}</div>`).join(''):'';
}

export function submitEntry(ev){
 ev.preventDefault();
 try{
  const date=$('#edate').value||today();
  const desc=$('#edesc').value.trim();
  const party=($('#eparty')&&$('#eparty').value.trim())||'';
  if(!desc)throw new Error('يرجى إدخال البيان');

  if(NEWT==='manual'){
   const lines=calcManual();
   const e=postEntry('manual',{date,desc,lines});
   toast('تم ترحيل القيد رقم '+e.ref);
   setNewEvent(null);requestRender();return;
  }

  if(EV[NEWT]&&EV[NEWT].items){
   const items=[];
   $('#itbl tbody tr').forEach(tr=>{
    const name=tr.querySelector('.iname').value.trim();
    const qty=num(tr.querySelector('.iqty').value);
    const price=num(tr.querySelector('.iprc').value);
    if(name||qty||price)items.push({name,qty,price,total:r2(qty*price)});
   });
   if(!items.length)throw new Error('يرجى إدخال صنف واحد على الأقل');
   const c=calcItems();
   if(c.gr<=0)throw new Error('إجمالي الفاتورة يجب أن يكون أكبر من صفر');
   const e=postEntry(NEWT,{date,desc,lines:c.lines,items,party,sum:{sub:c.sub,vat:c.vat,total:c.gr}});
   toast('تم ترحيل الفاتورة رقم '+e.ref);
   setNewEvent(null);requestRender();return;
  }

  const lines=buildSimpleLines();
  const e=postEntry(NEWT,{date,desc,lines,party});
  toast('تم ترحيل العملية رقم '+e.ref);
  setNewEvent(null);requestRender();
 }catch(err){
  toast(err.message||'حدث خطأ أثناء الحفظ','err');
 }
}

/* ========== دفتر اليومية ========== */
export function viewJournal(){
 const q=norm(Q);
 const list=db.entries.slice().reverse().filter(e=>{
  if(!q)return true;
  return String(e.no).includes(q)||norm(e.ref).includes(q)||norm(e.desc).includes(q)||norm(e.party).includes(q)||norm(e.user).includes(q)||e.lines.some(l=>norm(AN(l.acc)).includes(q)||norm(l.party).includes(q));
 });
 return `
  <div class="card">
   <div class="bar">
    <div class="f" style="flex:1;min-width:220px"><label>بحث في اليومية</label><input value="${esc(Q)}" data-action="search-journal" placeholder="رقم القيد، المرجع، البيان، الحساب، العميل أو المورد..."></div>
    <button class="btn sec" data-action="clear-search">مسح البحث</button>
   </div>
   ${list.length?list.map(e=>{
    const dr=e.lines.reduce((s,l)=>s+l.dr,0),cr=e.lines.reduce((s,l)=>s+l.cr,0);
    return `
     <div class="je ${e.reversed?'rev':''}">
      <div class="jh">
       <b>قيد #${e.no}</b>
       <span class="bd ok">${esc(e.ref)}</span>
       <span>${fd(e.date)}</span>
       <span>${esc((EV[e.type]||{}).t||e.type)}</span>
       <span class="mu">بواسطة: ${esc(e.user)}</span>
       <span class="sp"></span>
       ${e.reversed?'<span class="bd no">ملغى بعكسي</span>':''}
       ${e.reversalOf?'<span class="bd wn">عكس قيد #'+(e.reversalOf)+'</span>':''}
       <button class="btn sec sm" data-action="view-voucher" data-entry-id="${e.id}">مستند</button>
       ${can('reverse')&&!e.reversed&&!e.reversalOf?`<button class="btn dng sm" data-action="reverse-entry" data-entry-id="${e.id}">عكس القيد</button>`:''}
      </div>
      <div style="padding:8px 12px"><b>البيان:</b> ${esc(e.desc)}${e.party?` — <b>الطرف:</b> ${esc(e.party)}`:''}</div>
      <div class="tw">
       <table class="t">
        <thead><tr><th>الحساب</th><th>الطرف</th><th class="num">مدين</th><th class="num">دائن</th></tr></thead>
        <tbody>
         ${e.lines.map(l=>`<tr>
          <td class="${l.cr>0&&l.dr===0?'cr-l':''}">${esc(AN(l.acc))}</td>
          <td>${esc(l.party||'')}</td>
          <td class="num">${l.dr?money(l.dr):''}</td>
          <td class="num">${l.cr?money(l.cr):''}</td>
         </tr>`).join('')}
        </tbody>
        <tfoot><tr><td colspan="2">الإجمالي</td><td class="num">${money(dr)}</td><td class="num">${money(cr)}</td></tr></tfoot>
       </table>
      </div>
     </div>
    `;
   }).join(''):`<p class="mu" style="text-align:center">لا توجد قيود مطابقة للبحث.</p>`}
  </div>
 `;
}

/* ========== الأستاذ العام ========== */
export function viewLedger(){
 const opts=db.accounts.map(a=>`<option value="${a.c}" ${a.c===LA?'selected':''}>${esc(a.c+' - '+a.n)}</option>`).join('');
 const openM=sumsPred(e=>F.from&&e.date<F.from);
 let bal=bl(openM,LA);
 const rows=[];
 for(const e of db.entries){
  if(F.from&&e.date<F.from)continue;
  if(F.to&&e.date>F.to)continue;
  for(const l of e.lines){
   if(l.acc!==LA)continue;
   const a=AC(LA);
   const delta=(a&&a.s==='cr')?(l.cr-l.dr):(l.dr-l.cr);
   bal=r2(bal+delta);
   rows.push({e,l,bal});
  }
 }
 return `
  <div class="card">
   <div class="bar">
    <div class="f" style="min-width:260px"><label>الحساب</label><select data-action="ledger-account">${opts}</select></div>
    <div class="f"><label>من تاريخ</label><input type="date" value="${F.from}" data-action="set-period" data-period="from"></div>
    <div class="f"><label>إلى تاريخ</label><input type="date" value="${F.to}" data-action="set-period" data-period="to"></div>
   </div>
   <div class="totbox">
    <div>الحساب: <b>${esc(AN(LA))}</b></div>
    <div>رصيد أول المدة: <b>${fm(bl(openM,LA))}</b></div>
    <div>الرصيد الختامي: <b>${fm(bal)}</b></div>
   </div>
   <div class="tw">
    <table class="t">
     <thead><tr><th>التاريخ</th><th>المرجع</th><th>البيان</th><th>الطرف</th><th class="num">مدين</th><th class="num">دائن</th><th class="num">الرصيد</th></tr></thead>
     <tbody>
      ${rows.length?rows.map(r=>`<tr>
       <td>${fd(r.e.date)}</td><td>${esc(r.e.ref)}</td><td>${esc(r.e.desc)}</td><td>${esc(r.l.party||'')}</td>
       <td class="num">${r.l.dr?money(r.l.dr):''}</td><td class="num">${r.l.cr?money(r.l.cr):''}</td><td class="num">${fm(r.bal)}</td>
      </tr>`).join(''):`<tr><td colspan="7" class="mu" style="text-align:center">لا توجد حركات على هذا الحساب في الفترة المحددة.</td></tr>`}
     </tbody>
    </table>
   </div>
  </div>
 `;
}

/* ========== القوائم والتقارير ========== */
export function viewReports(){
 const m=sumsRange(F.from,F.to);
 const all=sumsPred(()=>!F.to||true);
 const net=netInc(m);
 return `
  <div class="card no-print">
   <div class="bar">
    <div class="tabs">
     <button class="${FT==='is'?'on':''}" data-action="report" data-report="is">قائمة الدخل</button>
     <button class="${FT==='bs'?'on':''}" data-action="report" data-report="bs">المركز المالي</button>
     <button class="${FT==='tb'?'on':''}" data-action="report" data-report="tb">ميزان المراجعة</button>
     <button class="${FT==='cf'?'on':''}" data-action="report" data-report="cf">التدفقات النقدية</button>
    </div>
    <div class="f"><label>من تاريخ</label><input type="date" value="${F.from}" data-action="set-period" data-period="from"></div>
    <div class="f"><label>إلى تاريخ</label><input type="date" value="${F.to}" data-action="set-period" data-period="to"></div>
    <button class="btn sec" data-action="print-report"><i class="fa-solid fa-print" aria-hidden="true"></i> طباعة</button>
   </div>
  </div>
  <div class="card stmt">
   <div class="sh">
    <h2>${esc(db.settings.store)}</h2>
    <p class="mu">الفترة من ${fd(F.from)} إلى ${fd(F.to)} — العملة: ${esc(db.settings.cur)}</p>
   </div>
   ${FT==='is'?renderIS(m,net):''}
   ${FT==='bs'?renderBS(all,net):''}
   ${FT==='tb'?renderTB(m):''}
   ${FT==='cf'?renderCF():''}
  </div>
 `;
}

export function renderIS(m,net){
 const revs=db.accounts.filter(a=>a.t==='revenue');
 const exps=db.accounts.filter(a=>a.t==='expense');
 const revTot=revs.reduce((s,a)=>s+cd(m,a.c),0);
 const expTot=exps.reduce((s,a)=>s+dc(m,a.c),0);
 return `
  <table class="st">
   <tr class="sec"><td colspan="2">الإيرادات</td></tr>
   ${revs.map(a=>`<tr class="in"><td>${esc(AN(a.c))}</td><td class="num">${fm(cd(m,a.c))}</td></tr>`).join('')}
   <tr class="sub"><td>إجمالي الإيرادات</td><td class="num">${fm(revTot)}</td></tr>
   <tr class="sec"><td colspan="2">المصروفات</td></tr>
   ${exps.map(a=>`<tr class="in"><td>${esc(AN(a.c))}</td><td class="num">${fm(dc(m,a.c))}</td></tr>`).join('')}
   <tr class="sub"><td>إجمالي المصروفات</td><td class="num">${fm(expTot)}</td></tr>
   <tr class="grand"><td>${net>=0?'صافي الربح':'صافي الخسارة'}</td><td class="num">${fm(net)}</td></tr>
  </table>
 `;
}

export function renderBS(all,net){
 const assets=db.accounts.filter(a=>a.t==='asset');
 const liab=db.accounts.filter(a=>a.t==='liability');
 const eq=db.accounts.filter(a=>a.t==='equity');
 const totA=assets.reduce((s,a)=>s+bl(all,a.c),0);
 const totL=liab.reduce((s,a)=>s+bl(all,a.c),0);
 const totE=eq.reduce((s,a)=>s+bl(all,a.c),0)+net;
 return `
  <table class="st">
   <tr class="sec"><td colspan="2">الأصول</td></tr>
   ${assets.map(a=>`<tr class="in"><td>${esc(AN(a.c))}</td><td class="num">${fm(bl(all,a.c))}</td></tr>`).join('')}
   <tr class="sub"><td>إجمالي الأصول</td><td class="num">${fm(totA)}</td></tr>
   <tr class="sec"><td colspan="2">الالتزامات وحقوق الملكية</td></tr>
   ${liab.map(a=>`<tr class="in"><td>${esc(AN(a.c))}</td><td class="num">${fm(bl(all,a.c))}</td></tr>`).join('')}
   ${eq.map(a=>`<tr class="in"><td>${esc(AN(a.c))}</td><td class="num">${fm(bl(all,a.c))}</td></tr>`).join('')}
   <tr class="in"><td>صافي دخل الفترة</td><td class="num">${fm(net)}</td></tr>
   <tr class="grand"><td>إجمالي الالتزامات وحقوق الملكية</td><td class="num">${fm(r2(totL+totE))}</td></tr>
  </table>
 `;
}

export function renderTB(m){
 let sdr=0,scr=0;
 return `
  <div class="tw">
   <table class="t">
    <thead><tr><th>الحساب</th><th>النوع</th><th class="num">مدين</th><th class="num">دائن</th></tr></thead>
    <tbody>
     ${db.accounts.map(a=>{
      const o=m[a.c]||{dr:0,cr:0};
      sdr=r2(sdr+o.dr);scr=r2(scr+o.cr);
      return `<tr><td>${esc(AN(a.c))}</td><td>${esc(TYPES[a.t]||a.t)}</td><td class="num">${money(o.dr)}</td><td class="num">${money(o.cr)}</td></tr>`;
     }).join('')}
    </tbody>
    <tfoot><tr><td colspan="2">الإجمالي</td><td class="num">${money(sdr)}</td><td class="num">${money(scr)}</td></tr></tfoot>
   </table>
  </div>
 `;
}

export function renderCF(){
 const byCat={op:0,inv:0,fin:0};
 for(const e of db.entries){
  if(F.from&&e.date<F.from)continue;
  if(F.to&&e.date>F.to)continue;
  let cashDelta=0;
  for(const l of e.lines)if(CASH.includes(l.acc))cashDelta=r2(cashDelta+(l.dr-l.cr));
  if(!cashDelta)continue;
  const cat=(CF[e.type]&&CF[e.type][0])||'op';
  byCat[cat]=r2(byCat[cat]+cashDelta);
 }
 const tot=r2(byCat.op+byCat.inv+byCat.fin);
 return `
  <table class="st">
   <tr class="in"><td>صافي التدفق النقدي من الأنشطة التشغيلية</td><td class="num">${fm(byCat.op)}</td></tr>
   <tr class="in"><td>صافي التدفق النقدي من الأنشطة الاستثمارية</td><td class="num">${fm(byCat.inv)}</td></tr>
   <tr class="in"><td>صافي التدفق النقدي من الأنشطة التمويلية</td><td class="num">${fm(byCat.fin)}</td></tr>
   <tr class="grand"><td>صافي التغير في النقدية</td><td class="num">${fm(tot)}</td></tr>
  </table>
 `;
}

/* ========== دليل الحسابات ========== */
export function viewAccounts(){
 const all=sumsPred(()=>true);
 return `
  <div class="card">
   <h3>دليل الحسابات المحاسبي</h3>
   <div class="tw">
    <table class="t">
     <thead><tr><th>الرمز</th><th>اسم الحساب</th><th>التصنيف</th><th>الطبيعة</th><th class="num">الرصيد الحالي</th></tr></thead>
     <tbody>
      ${db.accounts.map(a=>`<tr>
       <td>${esc(a.c)}</td><td>${esc(a.n)}</td><td>${esc(TYPES[a.t]||a.t)}</td>
       <td>${a.s==='cr'?'دائن':'مدين'}</td><td class="num">${fm(bl(all,a.c))}</td>
      </tr>`).join('')}
     </tbody>
    </table>
   </div>
  </div>
 `;
}

/* ========== المستخدمون والصلاحيات ========== */
export function viewUsers(){
 return `
  <div class="card">
   <h3>إضافة مستخدم جديد</h3>
   <form data-action="add-user" class="frm2">
    <div class="f"><label>الاسم الكامل</label><input id="u_name" required></div>
    <div class="f"><label>اسم المستخدم للدخول</label><input id="u_user" required></div>
    <div class="f"><label>كلمة السر</label><input type="password" id="u_pw" required minlength="6"></div>
    <div class="f"><label>الدور / الصلاحية</label>
     <select id="u_role">
      ${Object.entries(ROLES).map(([k,v])=>`<option value="${k}">${esc(v.n)}</option>`).join('')}
     </select>
    </div>
    <div class="f" style="grid-column:1/-1"><button class="btn pri">إضافة مستخدم</button></div>
   </form>
  </div>
  <div class="card">
   <h3>قائمة المستخدمين</h3>
   <div class="tw">
    <table class="t">
     <thead><tr><th>الاسم</th><th>اسم المستخدم</th><th>الدور</th><th>الحالة</th><th>إجراء</th></tr></thead>
     <tbody>
      ${db.users.map(u=>`<tr>
       <td>${esc(u.name)}</td><td>${esc(u.username)}</td><td>${esc((ROLES[u.role]||{}).n||u.role)}</td>
       <td>${u.active?'<span class="bd ok">نشط</span>':'<span class="bd no">موقوف</span>'}</td>
       <td>${u.main?'<span class="mu">حساب رئيسي</span>':`<button class="btn sec sm" data-action="toggle-user" data-user-id="${u.id}">${u.active?'إيقاف':'تفعيل'}</button>`}</td>
      </tr>`).join('')}
     </tbody>
    </table>
   </div>
  </div>
 `;
}

export function addUser(ev){
 ev.preventDefault();
 const name=$('#u_name').value.trim(),username=$('#u_user').value.trim(),pw=$('#u_pw').value,role=$('#u_role').value;
 if(db.users.some(x=>norm(x.username)===norm(username))){toast('اسم المستخدم موجود بالفعل','err');return}
 const u={id:db.nextUser++,name,username,hash:H(pw),role,active:true,main:false};
 db.users.push(u);L('إضافة مستخدم: '+username);save();toast('تمت إضافة المستخدم');requestRender();
}

export function toggleUser(id){
 const u=db.users.find(x=>x.id===id);if(!u||u.main)return;
 u.active=!u.active;L((u.active?'تفعيل':'إيقاف')+' مستخدم: '+u.username);save();requestRender();
}

/* ========== سجل الرقابة ========== */
export function viewLog(){
 return `
  <div class="card">
   <h3>سجل الرقابة والعمليات</h3>
   <div class="tw">
    <table class="t">
     <thead><tr><th>الوقت</th><th>المستخدم</th><th>النشاط</th></tr></thead>
     <tbody>
      ${db.log.slice(0,200).map(x=>`<tr>
       <td style="white-space:nowrap">${new Date(x.ts).toLocaleString('ar-EG')}</td>
       <td>${esc(x.user)}</td><td>${esc(x.a)}</td>
      </tr>`).join('')||`<tr><td colspan="3" class="mu" style="text-align:center">لا توجد سجلات بعد.</td></tr>`}
     </tbody>
    </table>
   </div>
  </div>
 `;
}

/* ========== الإعدادات والنسخ الاحتياطي ========== */
export function viewSettings(){
 return `
  <div class="card">
   <h3>إعدادات شركة الدهانات</h3>
   <form data-action="save-settings" class="frm2">
    <div class="f"><label>اسم الشركة / المعرض</label><input id="s_store" value="${esc(db.settings.store)}" required></div>
    <div class="f"><label>العملة</label><input id="s_cur" value="${esc(db.settings.cur)}" required></div>
    <div class="f"><label>نسبة الضريبة الافتراضية (%)</label><input type="number" step="0.01" id="s_vat" value="${db.settings.vat||0}"></div>
    <div class="f"><label>نسبة تكلفة البضاعة التلقائية عند البيع (%)</label><input type="number" step="0.01" id="s_cost" value="${db.settings.costPct||0}"><small>0 لتسجيل التكلفة يدوياً أو بقيد مستقل</small></div>
    <div class="f" style="grid-column:1/-1"><button class="btn pri">حفظ الإعدادات</button></div>
   </form>
  </div>
  <div class="card">
   <h3>النسخ الاحتياطي واستعادة البيانات</h3>
   <p class="mu">احفظ نسخة JSON على جهازك بشكل دوري لضمان عدم فقدان البيانات عند تغيير المتصفح أو الجهاز.</p>
   <div style="display:flex;gap:10px;flex-wrap:wrap">
    <button class="btn pri" data-action="export-backup"><i class="fa-solid fa-download" aria-hidden="true"></i> تحميل نسخة احتياطية</button>
    <label class="btn sec" style="margin:0"><i class="fa-solid fa-upload" aria-hidden="true"></i> استعادة نسخة احتياطية <input type="file" data-action="import-backup" accept=".json,application/json" hidden></label>
   </div>
  </div>
 `;
}

export function saveSettings(ev){
 ev.preventDefault();
 db.settings.store=$('#s_store').value.trim()||'شركة دهانات';
 db.settings.cur=$('#s_cur').value.trim()||'جنيه مصري';
 db.settings.vat=num($('#s_vat').value);
 db.settings.costPct=num($('#s_cost').value);
 L('تحديث إعدادات النظام');save();toast('تم حفظ الإعدادات');requestRender();
}

/* ========== مستند القيد / الفاتورة ========== */
export function showVoucher(id){
 const e=db.entries.find(x=>x.id===id);if(!e)return;
 const dr=e.lines.reduce((s,l)=>s+l.dr,0),cr=e.lines.reduce((s,l)=>s+l.cr,0);
 openModal(`
  <div class="doc">
   <div class="dh">
    <h2>${esc(db.settings.store)}</h2>
    <div>${esc((EV[e.type]||{}).t||'مستند قيد')} — <b>${esc(e.ref)}</b></div>
   </div>
   <div class="meta">
    <b>رقم القيد:</b> ${e.no} | <b>التاريخ:</b> ${fd(e.date)} | <b>المستخدم:</b> ${esc(e.user)}
    ${e.party?`<br><b>الطرف:</b> ${esc(e.party)}`:''}
    <br><b>البيان:</b> ${esc(e.desc)}
   </div>
   ${e.items&&e.items.length?`
    <div class="tw"><table class="t" style="margin-bottom:10px">
     <thead><tr><th>الصنف</th><th class="num">الكمية</th><th class="num">السعر</th><th class="num">الإجمالي</th></tr></thead>
     <tbody>${e.items.map(it=>`<tr><td>${esc(it.name)}</td><td class="num">${money(it.qty)}</td><td class="num">${money(it.price)}</td><td class="num">${money(it.total)}</td></tr>`).join('')}</tbody>
    </table></div>
   `:''}
   <div class="tw"><table class="t">
    <thead><tr><th>الحساب</th><th>الطرف</th><th class="num">مدين</th><th class="num">دائن</th></tr></thead>
    <tbody>${e.lines.map(l=>`<tr><td>${esc(AN(l.acc))}</td><td>${esc(l.party||'')}</td><td class="num">${l.dr?money(l.dr):''}</td><td class="num">${l.cr?money(l.cr):''}</td></tr>`).join('')}</tbody>
    <tfoot><tr><td colspan="2">الإجمالي</td><td class="num">${money(dr)}</td><td class="num">${money(cr)}</td></tr></tfoot>
   </table></div>
   <div class="no-print" style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px">
    <button class="btn pri" data-action="print-voucher"><i class="fa-solid fa-print" aria-hidden="true"></i> طباعة المستند</button>
    <button class="btn" data-action="close-modal">إغلاق</button>
   </div>
  </div>
 `);
}

/* ========== التشغيل الأولي ========== */