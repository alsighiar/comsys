import { KEY, ACC, ROLES } from './constants.js';
import { DEFAULT_ADMIN, DEFAULT_COMPANY, STORAGE_KEYS, H, norm, today, toast, r2 } from './utils.js';

export let db;
export let cur = null;

const FALLBACK_ADMIN = Object.freeze({
  username: 'admin',
  name: 'مدير النظام',
  password: 'ChangeMe123!'
});

const DEFAULT_ACCOUNTANT = Object.freeze({
  username: 'Dr .Tamer El Shekh',
  name: 'د. تامر الشيخ',
  password: '01002878190'
});

function getDefaultAdmin() {
  return { ...FALLBACK_ADMIN };
}

export function checkUserPermission(user, perm) {
  if (!user || !user.active) return false;
  const role = ROLES[user.role];
  if (!role || !Array.isArray(role.p)) return false;
  if (role.p.includes('*')) return true;
  const list = Array.isArray(perm) ? perm : [perm];
  return list.some(p => role.p.includes(p));
}

function seed() {
  const admin = getDefaultAdmin();
  return {
    v: 3,
    settings: { ...DEFAULT_COMPANY },
    users: [
      {
        id: 1,
        username: admin.username,
        name: admin.name,
        hash: H(admin.password),
        role: 'admin',
        active: true,
        main: true
      },
      {
        id: 2,
        username: DEFAULT_ACCOUNTANT.username,
        name: DEFAULT_ACCOUNTANT.name,
        hash: H(DEFAULT_ACCOUNTANT.password),
        role: 'accountant',
        active: true,
        main: false
      }
    ],
    accounts: JSON.parse(JSON.stringify(ACC)),
    products: [],
    parties: [],
    purchaseOrders: [],
    quotes: [],
    employees: [],
    payrollRuns: [],
    stockMoves: [],
    entries: [],
    log: [],
    counters: { je: 0, po: 0, qt: 0, pr: 0 },
    nextUser: 3,
    nextProduct: 1,
    nextParty: 1,
    nextPO: 1,
    nextQuote: 1,
    nextEmp: 1,
    nextPayroll: 1,
    nextStockMove: 1
  };
}

function ensureAdminAccount() {
  let changed = false;
  const admin = getDefaultAdmin();
  if (!db.users.some(u => norm(u.username) === norm(admin.username))) {
    const maxId = db.users.reduce((m, u) => Math.max(m, u.id || 0), 0);
    db.users.unshift({
      id: maxId + 1,
      username: admin.username,
      name: admin.name,
      hash: H(admin.password),
      role: 'admin',
      active: true,
      main: true
    });
    changed = true;
  }
  const tamer = db.users.find(u => norm(u.username) === norm(DEFAULT_ACCOUNTANT.username));
  if (!tamer) {
    const maxId = db.users.reduce((m, u) => Math.max(m, u.id || 0), 0);
    db.users.push({
      id: maxId + 1,
      username: DEFAULT_ACCOUNTANT.username,
      name: DEFAULT_ACCOUNTANT.name,
      hash: H(DEFAULT_ACCOUNTANT.password),
      role: 'accountant',
      active: true,
      main: false
    });
    changed = true;
  } else if (tamer.main) {
    tamer.main = false;
    tamer.role = 'accountant';
    changed = true;
  }
  return changed;
}

function ensureAccounts() {
  if (!Array.isArray(db.accounts) || !db.accounts.length) {
    db.accounts = JSON.parse(JSON.stringify(ACC));
    return true;
  }
  let changed = false;
  for (const std of ACC) {
    if (!db.accounts.some(a => a.c === std.c)) {
      db.accounts.push({ ...std });
      changed = true;
    }
  }
  if (changed) db.accounts.sort((a, b) => a.c.localeCompare(b.c));
  return changed;
}

export function load() {
  const key = STORAGE_KEYS.dbKey || KEY;
  let loaded = null;
  try {
    const raw = localStorage.getItem(key) || localStorage.getItem(KEY);
    loaded = raw ? JSON.parse(raw) : null;
  } catch (e) {
    loaded = null;
  }

  let dirty = false;
  if (!loaded || !Array.isArray(loaded.users) || loaded.users.length === 0) {
    db = seed();
    dirty = true;
  } else {
    db = loaded;
  }

  db.v = Math.max(3, Number(db.v || 2));
  db.settings = Object.assign({}, DEFAULT_COMPANY, db.settings || {});
  if (ensureAccounts()) dirty = true;
  if (ensureAdminAccount()) dirty = true;

  db.products = Array.isArray(db.products) ? db.products : [];
  db.parties = Array.isArray(db.parties) ? db.parties : [];
  db.purchaseOrders = Array.isArray(db.purchaseOrders) ? db.purchaseOrders : [];
  db.quotes = Array.isArray(db.quotes) ? db.quotes : [];
  db.employees = Array.isArray(db.employees) ? db.employees : [];
  db.payrollRuns = Array.isArray(db.payrollRuns) ? db.payrollRuns : [];
  db.stockMoves = Array.isArray(db.stockMoves) ? db.stockMoves : [];
  db.entries = Array.isArray(db.entries) ? db.entries : [];
  db.log = Array.isArray(db.log) ? db.log : [];
  db.counters = Object.assign({ je: 0, po: 0, qt: 0, pr: 0 }, db.counters || {});

  const maxId = (arr, fallback = 0) => arr.reduce((m, x) => Math.max(m, Number(x.id) || 0), fallback);
  db.nextUser = Math.max(db.nextUser || 1, maxId(db.users, 1) + 1);
  db.nextProduct = Math.max(db.nextProduct || 1, maxId(db.products, 0) + 1);
  db.nextParty = Math.max(db.nextParty || 1, maxId(db.parties, 0) + 1);
  db.nextPO = Math.max(db.nextPO || 1, maxId(db.purchaseOrders, 0) + 1);
  db.nextQuote = Math.max(db.nextQuote || 1, maxId(db.quotes, 0) + 1);
  db.nextEmp = Math.max(db.nextEmp || 1, maxId(db.employees, 0) + 1);
  db.nextPayroll = Math.max(db.nextPayroll || 1, maxId(db.payrollRuns, 0) + 1);
  db.nextStockMove = Math.max(db.nextStockMove || 1, maxId(db.stockMoves, 0) + 1);

  if (dirty) save();
}

export function save() {
  const key = STORAGE_KEYS.dbKey || KEY;
  try {
    localStorage.setItem(key, JSON.stringify(db));
  } catch (e) {
    toast('تعذر حفظ البيانات في المتصفح (تحقق من المساحة المتاحة)', 'err');
  }
}

export function L(a) {
  if (!db || !Array.isArray(db.log)) return;
  db.log.unshift({
    ts: Date.now(),
    user: cur ? `${cur.name} (${cur.username})` : 'النظام',
    a
  });
  if (db.log.length > 3000) db.log.length = 3000;
  save();
}

export function setCurrentUser(user) {
  cur = user;
}

export function getStorageStats() {
  const json = JSON.stringify(db || {});
  const kb = r2(new Blob([json]).size / 1024);
  return {
    kb,
    entries: (db && db.entries ? db.entries.length : 0),
    products: (db && db.products ? db.products.length : 0),
    parties: (db && db.parties ? db.parties.length : 0),
    users: (db && db.users ? db.users.length : 0)
  };
}

export function exportBackup() {
  if (!checkUserPermission(cur, 'backup')) {
    L('محاولة تصدير نسخة احتياطية بدون صلاحية');
    toast('ليس لديك صلاحية تصدير النسخة الاحتياطية', 'err');
    return false;
  }
  const payload = {
    ...db,
    exportedAt: new Date().toISOString(),
    appVersion: 3
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'paints-erp-backup-' + today() + '.json';
  a.click();
  URL.revokeObjectURL(a.href);
  L('تصدير نسخة احتياطية كاملة (JSON)');
  toast('تم تحميل ملف النسخة الاحتياطية بنجاح');
  return true;
}

export function importBackup(ev, onRestore) {
  if (!checkUserPermission(cur, 'backup')) {
    L('محاولة استيراد نسخة احتياطية بدون صلاحية');
    toast('ليس لديك صلاحية استعادة النسخة الاحتياطية', 'err');
    if (ev && ev.target) ev.target.value = '';
    return;
  }
  const f = ev.target && ev.target.files && ev.target.files[0];
  if (!f) return;
  const key = STORAGE_KEYS.dbKey || KEY;
  const prevRaw = localStorage.getItem(key);
  const prevUser = cur ? { ...cur } : null;
  const rd = new FileReader();
  rd.onload = () => {
    try {
      const parsed = JSON.parse(rd.result);
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.users) || !Array.isArray(parsed.accounts) || !Array.isArray(parsed.entries)) {
        throw new Error('ملف غير صالح');
      }
      localStorage.setItem(key, JSON.stringify(parsed));
      load();
      if (prevUser) {
        const matched = db.users.find(u => norm(u.username) === norm(prevUser.username));
        if (matched && matched.active) setCurrentUser(matched);
      }
      L('استعادة نسخة احتياطية كاملة من ملف JSON');
      save();
      toast('تمت استعادة قاعدة البيانات بنجاح');
      if (onRestore) onRestore();
    } catch (e) {
      if (prevRaw !== null) localStorage.setItem(key, prevRaw);
      load();
      if (prevUser) {
        const restored = db.users.find(u => norm(u.username) === norm(prevUser.username));
        if (restored) setCurrentUser(restored);
      }
      toast('تعذر استيراد الملف: تأكد من أنه ملف نسخة احتياطية JSON صحيح', 'err');
    }
  };
  rd.readAsText(f);
  ev.target.value = '';
}
