import { ROLES } from './constants.js';
import { db, cur, setCurrentUser, load, save, L, checkUserPermission } from './store.js';
import { $, norm, H, legacyH, prevH, APP_SECURITY, STORAGE_KEYS, toast, openModal, closeModal } from './utils.js';

let idleT;

const getLock = () => {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.lockKey)) || { n: 0, until: 0 };
  } catch (e) {
    return { n: 0, until: 0 };
  }
};

const setLock = o => {
  try {
    localStorage.setItem(STORAGE_KEYS.lockKey, JSON.stringify(o));
  } catch (e) {}
};

function showErr(m) {
  const e = $('#lerr');
  if (!e) return;
  e.textContent = m;
  e.hidden = false;
}

export const ROUTE_PERMS = Object.freeze({
  dash: 'dash',
  sales: ['sales_quote', 'add_sale', 'sale_return', 'collect', 'customers_view'],
  purchases: ['po', 'add_purchase', 'purchase_return', 'pay_supplier', 'suppliers_view'],
  inventory: ['inventory_view', 'inventory_manage'],
  finance: ['add_other', 'payroll', 'manual'],
  journal: 'journal',
  ledger: 'ledger',
  reports: ['reports', 'reports_sales', 'reports_purchases', 'reports_inventory', 'reports_cash', 'reports_financial'],
  accounts: 'accounts',
  users: 'users',
  log: 'log',
  settings: ['settings', 'backup']
});

export function hasPermission(perm) {
  return checkUserPermission(cur, perm);
}

export const can = hasPermission;

export function requirePermission(perm, actionLabel = 'هذا الإجراء') {
  if (hasPermission(perm)) return true;
  L('رفض صلاحية تنفيذ: ' + actionLabel);
  throw new Error('غير مصرح لك بتنفيذ: ' + actionLabel);
}

export function canRoute(routeName) {
  const req = ROUTE_PERMS[routeName];
  if (!req) return false;
  return hasPermission(req);
}

export function doLogin(ev, onStarted) {
  ev.preventDefault();
  $('#lerr').hidden = true;
  load();

  const lk = getLock();
  if (lk.until > Date.now()) {
    showErr('تم تعليق تسجيل الدخول مؤقتاً بسبب تكرار المحاولات الخاطئة. يرجى الانتظار ' + Math.ceil((lk.until - Date.now()) / 1000) + ' ثانية.');
    return;
  }

  const rawUser = $('#lu').value;
  const un = norm(rawUser);
  const pw = $('#lp').value;

  if (!un || !pw) {
    showErr('يرجى إدخال اسم المستخدم وكلمة المرور.');
    return;
  }

  const u = db.users.find(x => norm(x.username) === un);
  const passwordHash = H(pw);
  const matches = u && (u.hash === passwordHash || u.hash === prevH(pw) || u.hash === legacyH(pw));

  if (matches) {
    if (!u.active) {
      showErr('هذا الحساب موقوف حالياً. يرجى مراجعة مدير النظام.');
      L('محاولة دخول لحساب موقوف: ' + u.username);
      return;
    }
    u.hash = passwordHash;
    save();
    setLock({ n: 0, until: 0 });
    startSession(u, onStarted);
  } else {
    let n = (lk.n || 0) + 1;
    let until = 0;
    if (n >= APP_SECURITY.maxLoginAttempts) {
      until = Date.now() + APP_SECURITY.lockoutDurationMs;
      n = 0;
    }
    setLock({ n, until });
    setCurrentUser(null);
    L('محاولة دخول فاشلة باسم: ' + rawUser.trim());
    if (until) {
      showErr('تم تجاوز الحد المسموح للمحاولات الخاطئة. يرجى المحاولة بعد ' + Math.ceil(APP_SECURITY.lockoutDurationMs / 1000) + ' ثانية.');
    } else {
      showErr('اسم المستخدم أو كلمة المرور غير صحيحة. تأكد من صحة البيانات وحاول مرة أخرى.');
    }
  }
}

function startSession(u, onStarted) {
  setCurrentUser(u);
  $('#login').hidden = true;
  $('#app').hidden = false;
  $('#sname').textContent = db.settings.store || 'شركة دهانات';
  $('#uinfo').textContent = u.name + ' — ' + (ROLES[u.role] ? ROLES[u.role].n : u.role);
  L('تسجيل دخول ناجح');
  resetIdle();
  if (onStarted) onStarted();
}

export function logout() {
  if (cur) L('تسجيل خروج');
  setCurrentUser(null);
  clearTimeout(idleT);
  $('#app').hidden = true;
  $('#login').hidden = false;
  $('#lu').value = '';
  $('#lp').value = '';
  $('#lerr').hidden = true;
  $('#lstore').textContent = (db && db.settings && db.settings.store) || 'شركة دهانات';
}

export function resetIdle() {
  clearTimeout(idleT);
  if (!cur) return;
  idleT = setTimeout(() => {
    toast('انتهت مهلة الجلسة لعدم النشاط');
    logout();
  }, APP_SECURITY.idleTimeoutMs);
}

export function changePw() {
  if (!cur) return;
  openModal(`
    <h3><i class="fa-solid fa-key" aria-hidden="true"></i> تغيير كلمة المرور</h3>
    <form data-action="save-password">
      <div class="f"><label>كلمة المرور الحالية</label><input type="password" id="pw_old" required></div>
      <div class="f"><label>كلمة المرور الجديدة</label><input type="password" id="pw_new" required minlength="6"></div>
      <div class="f"><label>تأكيد كلمة المرور الجديدة</label><input type="password" id="pw_cnf" required minlength="6"></div>
      <div style="display:flex;gap:8px;justify-content:flex-end">
        <button type="button" class="btn sec" data-action="close-modal">إلغاء</button>
        <button class="btn pri">حفظ كلمة المرور</button>
      </div>
    </form>
  `);
}

export function savePw(ev) {
  ev.preventDefault();
  if (!cur) return;
  const o = $('#pw_old').value;
  const n = $('#pw_new').value;
  const c = $('#pw_cnf').value;
  if (H(o) !== cur.hash && prevH(o) !== cur.hash && legacyH(o) !== cur.hash) {
    toast('كلمة المرور الحالية غير صحيحة', 'err');
    return;
  }
  if (n.length < 6) {
    toast('كلمة المرور الجديدة يجب ألا تقل عن 6 أحرف أو أرقام', 'err');
    return;
  }
  if (n !== c) {
    toast('تأكيد كلمة المرور غير متطابق', 'err');
    return;
  }
  const u = db.users.find(x => x.id === cur.id);
  if (!u) return;
  u.hash = H(n);
  cur.hash = u.hash;
  L('تغيير كلمة المرور للحساب');
  save();
  closeModal();
  toast('تم تحديث كلمة المرور بنجاح');
}
