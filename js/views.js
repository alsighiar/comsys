import { EV, ROLES, TYPES } from './constants.js';
import { db, cur, L, save, getStorageStats } from './store.js';
import { hasPermission, requirePermission } from './auth.js';
import { AC, AN, sumsPred, bl, getPartyStatement } from './accounting.js';
import { $, esc, r2, money, fm, num, H, norm, today, fd, toast, openModal } from './utils.js';

let Q = '';
let J_TYPE = '';
let J_FROM = '';
let J_TO = '';
let LA = '1000';
const LF = { from: today().slice(0, 4) + '-01-01', to: today() };
let requestRender = () => {};

export function setRenderCallback(cb) { requestRender = cb; }
export function setSearch(val) { Q = val; }
export function setJournalFilter(key, val) {
  if (key === 'type') J_TYPE = val;
  else if (key === 'from') J_FROM = val;
  else if (key === 'to') J_TO = val;
}
export function clearJournalFilters() { Q = ''; J_TYPE = ''; J_FROM = ''; J_TO = ''; }
export function setLedgerAccount(val) { LA = val; }
export function setLedgerPeriod(key, val) { LF[key] = val; }

/* ========== دفتر اليومية (جدول احترافي منظم) ========== */
export function viewJournal() {
  requirePermission('journal', 'عرض دفتر اليومية');
  const q = norm(Q);
  const list = db.entries.slice().reverse().filter(e => {
    if (J_TYPE && e.type !== J_TYPE) return false;
    if (J_FROM && e.date < J_FROM) return false;
    if (J_TO && e.date > J_TO) return false;
    if (!q) return true;
    return (
      String(e.no).includes(q) ||
      norm(e.ref).includes(q) ||
      norm(e.desc).includes(q) ||
      norm(e.party).includes(q) ||
      norm(e.user).includes(q) ||
      e.lines.some(l => norm(AN(l.acc)).includes(q) || norm(l.party).includes(q))
    );
  });

  const totalValue = r2(list.reduce((s, e) => s + e.lines.reduce((x, l) => x + l.dr, 0), 0));

  return `
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px">
        <h3><i class="fa-solid fa-book-journal-whills"></i> دفتر اليومية العام (${list.length} قيد)</h3>
        <span class="bd ok">إجمالي قيمة القيود المعروضة: ${money(totalValue)} ${esc(db.settings.cur)}</span>
      </div>
      <div class="bar no-print">
        <div class="f" style="flex:1;min-width:220px"><label>بحث</label><input value="${esc(Q)}" data-action="search-journal" placeholder="رقم القيد، المرجع، البيان، الحساب، العميل أو المورد..."></div>
        <div class="f"><label>نوع العملية</label>
          <select data-action="journal-filter" data-key="type">
            <option value="">كل العمليات</option>
            ${Object.entries(EV).map(([k, v]) => `<option value="${k}" ${J_TYPE === k ? 'selected' : ''}>${esc(v.t)}</option>`).join('')}
          </select>
        </div>
        <div class="f"><label>من تاريخ</label><input type="date" value="${J_FROM}" data-action="journal-filter" data-key="from"></div>
        <div class="f"><label>إلى تاريخ</label><input type="date" value="${J_TO}" data-action="journal-filter" data-key="to"></div>
        <button class="btn sec" data-action="clear-search">مسح الفلاتر</button>
      </div>

      <div class="tw">
        <table class="t">
          <thead>
            <tr>
              <th>رقم</th>
              <th>المرجع</th>
              <th>التاريخ</th>
              <th>النوع</th>
              <th>البيان والطرف</th>
              <th>أطراف القيد (مدين / دائن)</th>
              <th class="num">القيمة</th>
              <th>الحالة</th>
              <th class="no-print">إجراء</th>
            </tr>
          </thead>
          <tbody>
            ${list.length ? list.map(e => {
              const dr = r2(e.lines.reduce((s, l) => s + l.dr, 0));
              const linesSummary = e.lines.map(l =>
                `<div class="jline-mini">${l.dr ? `<span class="tag-dr">مدين</span>` : `<span class="tag-cr">دائن</span>`} ${esc(AN(l.acc))}${l.party ? ` (${esc(l.party)})` : ''}: <b class="num">${money(l.dr || l.cr)}</b></div>`
              ).join('');
              return `
                <tr class="${e.reversed ? 'rev' : ''}">
                  <td><b>#${e.no}</b></td>
                  <td><span class="bd ok">${esc(e.ref)}</span></td>
                  <td style="white-space:nowrap">${fd(e.date)}</td>
                  <td>${esc((EV[e.type] || {}).t || e.type)}</td>
                  <td>
                    <div><b>${esc(e.desc)}</b></div>
                    ${e.party ? `<small class="mu">الطرف: ${esc(e.party)}</small>` : ''}
                    <small class="mu" style="display:block">بواسطة: ${esc(e.user)}</small>
                  </td>
                  <td>${linesSummary}</td>
                  <td class="num"><b>${money(dr)}</b></td>
                  <td>
                    ${e.reversed ? '<span class="bd no">ملغى بعكسي</span>' : (e.reversalOf ? `<span class="bd wn">عكس #${e.reversalOf}</span>` : '<span class="bd ok">معتمد</span>')}
                  </td>
                  <td class="no-print" style="white-space:nowrap">
                    <button class="btn sec sm" data-action="view-voucher" data-entry-id="${e.id}">مستند</button>
                    ${hasPermission('reverse') && !e.reversed && !e.reversalOf ? `<button class="btn dng sm" data-action="reverse-entry" data-entry-id="${e.id}">عكس</button>` : ''}
                  </td>
                </tr>
              `;
            }).join('') : `<tr><td colspan="9" class="mu" style="text-align:center">لا توجد قيود مطابقة للبحث أو الفلتر.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

/* ========== الأستاذ العام ========== */
export function viewLedger() {
  requirePermission('ledger', 'عرض الأستاذ العام');
  const opts = db.accounts.map(a => `<option value="${a.c}" ${a.c === LA ? 'selected' : ''}>${esc(a.c + ' - ' + a.n)}</option>`).join('');
  const openM = sumsPred(e => LF.from && e.date < LF.from);
  let bal = bl(openM, LA);
  const rows = [];

  for (const e of db.entries) {
    if (LF.from && e.date < LF.from) continue;
    if (LF.to && e.date > LF.to) continue;
    for (const l of e.lines) {
      if (l.acc !== LA) continue;
      const a = AC(LA);
      const delta = (a && a.s === 'cr') ? (l.cr - l.dr) : (l.dr - l.cr);
      bal = r2(bal + delta);
      rows.push({ e, l, bal });
    }
  }

  return `
    <div class="card">
      <h3><i class="fa-solid fa-book-open"></i> دفتر الأستاذ العام</h3>
      <div class="bar no-print">
        <div class="f" style="min-width:280px"><label>الحساب</label><select data-action="ledger-account">${opts}</select></div>
        <div class="f"><label>من تاريخ</label><input type="date" value="${LF.from}" data-action="set-ledger-period" data-period="from"></div>
        <div class="f"><label>إلى تاريخ</label><input type="date" value="${LF.to}" data-action="set-ledger-period" data-period="to"></div>
      </div>
      <div class="totbox">
        <div>الحساب: <b>${esc(AN(LA))}</b></div>
        <div>رصيد أول المدة: <b>${fm(bl(openM, LA))}</b></div>
        <div>الرصيد الختامي: <b>${fm(bal)}</b> ${esc(db.settings.cur)}</div>
      </div>
      <div class="tw">
        <table class="t">
          <thead><tr><th>التاريخ</th><th>المرجع</th><th>البيان</th><th>الطرف</th><th class="num">مدين</th><th class="num">دائن</th><th class="num">الرصيد</th></tr></thead>
          <tbody>
            ${rows.length ? rows.map(r => `<tr>
              <td>${fd(r.e.date)}</td><td>${esc(r.e.ref)}</td><td>${esc(r.e.desc)}</td><td>${esc(r.l.party || '—')}</td>
              <td class="num">${r.l.dr ? money(r.l.dr) : ''}</td><td class="num">${r.l.cr ? money(r.l.cr) : ''}</td><td class="num"><b>${fm(r.bal)}</b></td>
            </tr>`).join('') : `<tr><td colspan="7" class="mu" style="text-align:center">لا توجد حركات على هذا الحساب في الفترة المحددة.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

/* ========== دليل الحسابات ========== */
export function viewAccounts() {
  requirePermission('accounts', 'عرض دليل الحسابات');
  const all = sumsPred(() => true);
  return `
    <div class="card">
      <h3><i class="fa-solid fa-scale-balanced"></i> دليل الحسابات المحاسبي</h3>
      <div class="tw">
        <table class="t">
          <thead><tr><th>الرمز</th><th>اسم الحساب</th><th>التصنيف</th><th>الطبيعة</th><th class="num">الرصيد الحالي</th></tr></thead>
          <tbody>
            ${db.accounts.map(a => `<tr>
              <td><b>${esc(a.c)}</b></td><td>${esc(a.n)}</td><td>${esc(TYPES[a.t] || a.t)}</td>
              <td>${a.s === 'cr' ? 'دائن' : 'مدين'}</td><td class="num"><b>${fm(bl(all, a.c))}</b></td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

/* ========== المستخدمون والصلاحيات ========== */
export function viewUsers() {
  requirePermission('users', 'إدارة المستخدمين والصلاحيات');
  return `
    <div class="card">
      <h3><i class="fa-solid fa-user-plus"></i> إضافة مستخدم جديد</h3>
      <form data-action="add-user" class="frm2">
        <div class="f"><label>الاسم الكامل</label><input id="u_name" required></div>
        <div class="f"><label>اسم المستخدم للدخول</label><input id="u_user" required></div>
        <div class="f"><label>كلمة المرور</label><input type="password" id="u_pw" required minlength="6"></div>
        <div class="f"><label>الدور / الصلاحية</label>
          <select id="u_role">
            ${Object.entries(ROLES).filter(([k]) => k !== 'purchaser').map(([k, v]) => `<option value="${k}">${esc(v.n)}</option>`).join('')}
          </select>
        </div>
        <div class="f" style="grid-column:1/-1"><button class="btn pri">إضافة مستخدم</button></div>
      </form>
    </div>

    <div class="card">
      <h3><i class="fa-solid fa-users-gear"></i> قائمة المستخدمين وصلاحيات الأدوار</h3>
      <div class="tw" style="margin-bottom:16px">
        <table class="t">
          <thead><tr><th>الاسم</th><th>اسم المستخدم</th><th>الدور</th><th>الحالة</th><th>إجراء</th></tr></thead>
          <tbody>
            ${db.users.map(u => `<tr>
              <td><b>${esc(u.name)}</b></td><td><code>${esc(u.username)}</code></td><td>${esc((ROLES[u.role] || {}).n || u.role)}</td>
              <td>${u.active ? '<span class="bd ok">نشط</span>' : '<span class="bd no">موقوف</span>'}</td>
              <td>${u.main ? '<span class="mu">المدير الرئيسي</span>' : `<button class="btn sec sm" data-action="toggle-user" data-user-id="${u.id}">${u.active ? 'إيقاف' : 'تفعيل'}</button>`}</td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>
      <div class="tw">
        <table class="t">
          <thead><tr><th>الدور</th><th>نطاق الصلاحيات</th></tr></thead>
          <tbody>
            ${Object.entries(ROLES).filter(([k]) => k !== 'purchaser').map(([, v]) => `<tr><td><b>${esc(v.n)}</b></td><td>${esc(v.d)}</td></tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

export function addUser(ev) {
  ev.preventDefault();
  try {
    requirePermission('users', 'إضافة مستخدم');
    const name = $('#u_name').value.trim();
    const username = $('#u_user').value.trim();
    const pw = $('#u_pw').value;
    const role = $('#u_role').value;
    if (!ROLES[role]) throw new Error('الدور المحدد غير صالح');
    if (db.users.some(x => norm(x.username) === norm(username))) {
      toast('اسم المستخدم موجود بالفعل', 'err');
      return;
    }
    const u = { id: db.nextUser++, name, username, hash: H(pw), role, active: true, main: false };
    db.users.push(u);
    L('إضافة مستخدم جديد: ' + username + ' (' + ROLES[role].n + ')');
    save();
    toast('تمت إضافة المستخدم بنجاح');
    requestRender();
  } catch (err) {
    toast(err.message, 'err');
  }
}

export function toggleUser(id) {
  try {
    requirePermission('users', 'تفعيل أو إيقاف مستخدم');
    const u = db.users.find(x => x.id === id);
    if (!u || u.main) return;
    u.active = !u.active;
    L((u.active ? 'تفعيل' : 'إيقاف') + ' حساب المستخدم: ' + u.username);
    save();
    requestRender();
  } catch (err) {
    toast(err.message, 'err');
  }
}

/* ========== سجل الرقابة ========== */
export function viewLog() {
  requirePermission('log', 'عرض سجل الرقابة');
  return `
    <div class="card">
      <h3><i class="fa-solid fa-shield-halved"></i> سجل الرقابة والمراجعة (آخر 250 نشاط)</h3>
      <div class="tw">
        <table class="t">
          <thead><tr><th>الوقت والتاريخ</th><th>المستخدم</th><th>النشاط المسجل</th></tr></thead>
          <tbody>
            ${db.log.slice(0, 250).map(x => `<tr>
              <td style="white-space:nowrap">${new Date(x.ts).toLocaleString('ar-EG')}</td>
              <td>${esc(x.user)}</td><td>${esc(x.a)}</td>
            </tr>`).join('') || `<tr><td colspan="3" class="mu" style="text-align:center">لا توجد سجلات بعد.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

/* ========== الإعدادات والنسخ الاحتياطي والمزامنة ========== */
function renderBackupCardHTML() {
  const st = getStorageStats();
  return `
    <div class="card">
      <h3><i class="fa-solid fa-cloud-arrow-up"></i> النسخ الاحتياطي والمزامنة بين الأجهزة</h3>
      <p class="mu">
        تُحفظ بيانات النظام محلياً داخل متصفح هذا الجهاز مع تهيئة تلقائية لحساب المدير والجداول الأساسية عند فتح الرابط على أي جهاز جديد.
        لنقل البيانات الكاملة (الفواتير، المخزون، العملاء، الموردين، والقيود) إلى جهاز أو متصفح آخر، صدّر ملف النسخة الاحتياطية (JSON) ثم استورده على الجهاز الجديد بضغطة زر.
      </p>
      <div class="totbox">
        <div>حجم قاعدة البيانات: <b>${st.kb} KB</b></div>
        <div>القيود والفواتير: <b>${st.entries}</b></div>
        <div>أصناف الدهانات: <b>${st.products}</b></div>
        <div>العملاء والموردون: <b>${st.parties}</b></div>
        <div>المستخدمون: <b>${st.users}</b></div>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <button class="btn pri" data-action="export-backup"><i class="fa-solid fa-download"></i> تصدير نسخة احتياطية كاملة (JSON)</button>
        <label class="btn sec" style="margin:0"><i class="fa-solid fa-upload"></i> استيراد ومزامنة من ملف JSON <input type="file" data-action="import-backup" accept=".json,application/json" hidden></label>
      </div>
    </div>
  `;
}

export function viewSettings() {
  const canSettings = hasPermission('settings');
  const canBackup = hasPermission('backup');
  if (!canSettings && !canBackup) requirePermission('settings', 'الإعدادات');

  return `
    ${canSettings ? `
    <div class="card">
      <h3><i class="fa-solid fa-gear"></i> إعدادات شركة الدهانات</h3>
      <form data-action="save-settings" class="frm2">
        <div class="f"><label>اسم الشركة / المعرض</label><input id="s_store" value="${esc(db.settings.store)}" required></div>
        <div class="f"><label>العملة الافتراضية</label><input id="s_cur" value="${esc(db.settings.cur)}" required></div>
        <div class="f"><label>نسبة ضريبة القيمة المضافة (%)</label><input type="number" step="0.01" id="s_vat" value="${db.settings.vat || 0}"></div>
        <div class="f"><label>نسبة تكلفة البضاعة التلقائية عند عدم ربط تكلفة (%)</label><input type="number" step="0.01" id="s_cost" value="${db.settings.costPct || 0}"><small>تُستخدم فقط إذا كانت تكلفة الصنف صفراً</small></div>
        <div class="f" style="grid-column:1/-1"><button class="btn pri">حفظ الإعدادات</button></div>
      </form>
    </div>` : ''}
    ${canBackup ? renderBackupCardHTML() : ''}
  `;
}

export function openBackupModal() {
  try {
    requirePermission('backup', 'النسخ الاحتياطي والمزامنة');
    openModal(`
      ${renderBackupCardHTML()}
      <div style="display:flex;justify-content:flex-end">
        <button type="button" class="btn sec" data-action="close-modal">إغلاق</button>
      </div>
    `);
  } catch (err) {
    toast(err.message, 'err');
  }
}

export function saveSettings(ev) {
  ev.preventDefault();
  try {
    requirePermission('settings', 'حفظ إعدادات النظام');
    db.settings.store = $('#s_store').value.trim() || 'شركة دهانات';
    db.settings.cur = $('#s_cur').value.trim() || 'جنيه مصري';
    db.settings.vat = num($('#s_vat').value);
    db.settings.costPct = num($('#s_cost').value);
    L('تحديث إعدادات الشركة والضريبة');
    save();
    toast('تم حفظ الإعدادات بنجاح');
    requestRender();
  } catch (err) {
    toast(err.message, 'err');
  }
}

/* ========== نوافذ الطباعة وكشوف الحسابات ========== */
export function showVoucher(id) {
  const e = db.entries.find(x => x.id === id);
  if (!e) return;
  const dr = e.lines.reduce((s, l) => s + l.dr, 0);
  const cr = e.lines.reduce((s, l) => s + l.cr, 0);
  const showGL = hasPermission('journal') || hasPermission('ledger');

  openModal(`
    <div class="doc">
      <div class="dh">
        <h2>${esc(db.settings.store)}</h2>
        <div>${esc((EV[e.type] || {}).t || 'مستند مالي')} — <b>${esc(e.ref)}</b></div>
      </div>
      <div class="meta">
        <b>رقم القيد:</b> ${e.no} | <b>التاريخ:</b> ${fd(e.date)} | <b>المسؤول:</b> ${esc(e.user)}
        ${e.party ? `<br><b>الطرف:</b> ${esc(e.party)}` : ''}
        <br><b>البيان:</b> ${esc(e.desc)}
      </div>
      ${e.items && e.items.length ? `
        <div class="tw"><table class="t" style="margin-bottom:12px">
          <thead><tr><th>الصنف</th><th>كود اللون</th><th>الوحدة</th><th class="num">الكمية</th><th class="num">السعر</th><th class="num">الإجمالي</th></tr></thead>
          <tbody>${e.items.map(it => `<tr><td>${esc(it.name)}</td><td>${esc(it.colorCode || '—')}</td><td>${esc(it.unit || '—')}</td><td class="num">${money(it.qty)}</td><td class="num">${money(it.price)}</td><td class="num">${money(it.total)}</td></tr>`).join('')}</tbody>
          ${e.sum ? `<tfoot><tr><td colspan="5">الصافي: ${money(e.sum.sub)} | الضريبة: ${money(e.sum.vat)} | الإجمالي النهائي</td><td class="num">${money(e.sum.total)}</td></tr></tfoot>` : ''}
        </table></div>
      ` : ''}
      ${showGL ? `
        <div class="tw"><table class="t">
          <thead><tr><th>الحساب</th><th>الطرف</th><th class="num">مدين</th><th class="num">دائن</th></tr></thead>
          <tbody>${e.lines.map(l => `<tr><td>${esc(AN(l.acc))}</td><td>${esc(l.party || '')}</td><td class="num">${l.dr ? money(l.dr) : ''}</td><td class="num">${l.cr ? money(l.cr) : ''}</td></tr>`).join('')}</tbody>
          <tfoot><tr><td colspan="2">الإجمالي</td><td class="num">${money(dr)}</td><td class="num">${money(cr)}</td></tr></tfoot>
        </table></div>
      ` : `<div class="totbox"><div>إجمالي قيمة المستند: <b>${money(dr)}</b> ${esc(db.settings.cur)}</div></div>`}
      <div class="no-print" style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px">
        <button class="btn pri" data-action="print-voucher"><i class="fa-solid fa-print"></i> طباعة المستند</button>
        <button class="btn sec" data-action="close-modal">إغلاق</button>
      </div>
    </div>
  `);
}

export function showQuotePrint(id) {
  const q = db.quotes.find(x => x.id === Number(id));
  if (!q) return;
  openModal(`
    <div class="doc">
      <div class="dh"><h2>${esc(db.settings.store)}</h2><div>عرض سعر — <b>${esc(q.ref)}</b></div></div>
      <div class="meta"><b>العميل:</b> ${esc(q.customerName)} | <b>التاريخ:</b> ${fd(q.date)} | <b>صالح حتى:</b> ${fd(q.validUntil)}${q.notes ? `<br><b>ملاحظات:</b> ${esc(q.notes)}` : ''}</div>
      <div class="tw"><table class="t">
        <thead><tr><th>الصنف</th><th>كود اللون</th><th>الوحدة</th><th class="num">الكمية</th><th class="num">السعر</th><th class="num">الإجمالي</th></tr></thead>
        <tbody>${q.items.map(it => `<tr><td>${esc(it.name)}</td><td>${esc(it.colorCode || '—')}</td><td>${esc(it.unit)}</td><td class="num">${money(it.qty)}</td><td class="num">${money(it.price)}</td><td class="num">${money(it.total)}</td></tr>`).join('')}</tbody>
        <tfoot><tr><td colspan="5">الصافي: ${money(q.sub)} | الضريبة (${q.vatRate}%): ${money(q.vat)} | الإجمالي</td><td class="num">${money(q.total)}</td></tr></tfoot>
      </table></div>
      <div class="no-print" style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px">
        <button class="btn pri" data-action="print-voucher"><i class="fa-solid fa-print"></i> طباعة عرض السعر</button>
        <button class="btn sec" data-action="close-modal">إغلاق</button>
      </div>
    </div>
  `);
}

export function showPOPrint(id) {
  const po = db.purchaseOrders.find(x => x.id === Number(id));
  if (!po) return;
  openModal(`
    <div class="doc">
      <div class="dh"><h2>${esc(db.settings.store)}</h2><div>أمر شراء — <b>${esc(po.ref)}</b></div></div>
      <div class="meta"><b>المورد:</b> ${esc(po.supplierName)} | <b>التاريخ:</b> ${fd(po.date)} | <b>التوريد المتوقع:</b> ${fd(po.expectedDate)}${po.notes ? `<br><b>ملاحظات:</b> ${esc(po.notes)}` : ''}</div>
      <div class="tw"><table class="t">
        <thead><tr><th>الصنف</th><th>كود اللون</th><th>الوحدة</th><th class="num">الكمية</th><th class="num">سعر التوريد</th><th class="num">الإجمالي</th></tr></thead>
        <tbody>${po.items.map(it => `<tr><td>${esc(it.name)}</td><td>${esc(it.colorCode || '—')}</td><td>${esc(it.unit)}</td><td class="num">${money(it.qty)}</td><td class="num">${money(it.price)}</td><td class="num">${money(it.total)}</td></tr>`).join('')}</tbody>
        <tfoot><tr><td colspan="5">الصافي: ${money(po.sub)} | الضريبة (${po.vatRate}%): ${money(po.vat)} | الإجمالي</td><td class="num">${money(po.total)}</td></tr></tfoot>
      </table></div>
      <div class="no-print" style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px">
        <button class="btn pri" data-action="print-voucher"><i class="fa-solid fa-print"></i> طباعة أمر الشراء</button>
        <button class="btn sec" data-action="close-modal">إغلاق</button>
      </div>
    </div>
  `);
}

export function showPartyStatementModal(acc, partyName) {
  requirePermission(acc === '2000' ? 'suppliers_view' : 'customers_view', 'عرض كشف حساب');
  const st = getPartyStatement(acc, partyName);
  const label = acc === '2000' ? 'كشف حساب مورد' : 'كشف حساب عميل';
  openModal(`
    <div class="doc">
      <div class="dh"><h2>${esc(db.settings.store)}</h2><div>${label}: <b>${esc(partyName)}</b></div></div>
      <div class="totbox">
        <div>الرصيد الافتتاحي: <b>${fm(st.openBal)}</b></div>
        <div>الرصيد الحالي المستحق: <b>${fm(st.closingBal)}</b> ${esc(db.settings.cur)}</div>
      </div>
      <div class="tw"><table class="t">
        <thead><tr><th>التاريخ</th><th>المرجع</th><th>البيان</th><th class="num">مدين</th><th class="num">دائن</th><th class="num">الرصيد</th></tr></thead>
        <tbody>
          ${st.rows.length ? st.rows.map(r => `<tr class="${r.reversed ? 'rev' : ''}">
            <td>${fd(r.date)}</td><td>${esc(r.ref)}</td><td>${esc(r.desc)}</td>
            <td class="num">${r.dr ? money(r.dr) : ''}</td><td class="num">${r.cr ? money(r.cr) : ''}</td><td class="num"><b>${fm(r.balance)}</b></td>
          </tr>`).join('') : `<tr><td colspan="6" class="mu" style="text-align:center">لا توجد حركات مسجلة لهذا الطرف</td></tr>`}
        </tbody>
      </table></div>
      <div class="no-print" style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px">
        <button class="btn pri" data-action="print-voucher"><i class="fa-solid fa-print"></i> طباعة كشف الحساب</button>
        <button class="btn sec" data-action="close-modal">إغلاق</button>
      </div>
    </div>
  `);
}
