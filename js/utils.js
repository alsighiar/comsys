import * as fallbackConfig from './config.example.js';

function isMissingConfigError(error) {
  if (error && error.code === 'ERR_MODULE_NOT_FOUND') return true;
  if (!(error instanceof TypeError)) return false;
  return /failed to fetch dynamically imported module|importing a module script failed|error loading dynamically imported module/i.test(error.message);
}

let localConfig;
try {
  localConfig = await import('./config.js');
} catch (error) {
  if (!isMissingConfigError(error)) throw error;
  localConfig = fallbackConfig;
}

export const DEFAULT_ADMIN = Object.freeze({ ...fallbackConfig.DEFAULT_ADMIN, ...(localConfig.DEFAULT_ADMIN || {}) });
export const APP_SECURITY = Object.freeze({ ...fallbackConfig.APP_SECURITY, ...(localConfig.APP_SECURITY || {}) });
export const STORAGE_KEYS = Object.freeze({ ...fallbackConfig.STORAGE_KEYS, ...(localConfig.STORAGE_KEYS || {}) });
export const DEFAULT_COMPANY = Object.freeze({ ...fallbackConfig.DEFAULT_COMPANY, ...(localConfig.DEFAULT_COMPANY || {}) });

export const $ = s => document.querySelector(s);
export const $$ = s => Array.from(document.querySelectorAll(s));
export const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const r2 = n => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
export const money = n => {
  n = r2(n);
  if (Object.is(n, -0)) n = 0;
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};
export const fm = n => { n = r2(n); return n < 0 ? '(' + money(-n) + ')' : money(n); };
export const num = s => {
  s = String(s == null ? '' : s)
    .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
    .replace(/٫/g, '.')
    .replace(/[,٬\s]/g, '');
  const x = parseFloat(s);
  return isFinite(x) ? x : 0;
};
export const pad = (n, l = 2) => String(n).padStart(l, '0');
export const dstr = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
export const today = () => dstr(new Date());
export const fd = d => d ? d.split('-').reverse().join('/') : '';
export const norm = s => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();

export function hash(s) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0, ch; i < s.length; i++) {
    ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

export const H = p => hash(APP_SECURITY.saltPrefix + String(p) + APP_SECURITY.saltSuffix);
export const legacyH = p => hash('paints$' + String(p) + '$acc');
export const prevH = p => hash('app_prefix_' + String(p) + '_app_suffix');

export function toast(m, t) {
  const e = $('#toast');
  if (!e) return;
  e.textContent = m;
  e.className = t === 'err' ? 'err' : '';
  e.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { e.hidden = true; }, t === 'err' ? 5000 : 2500);
}

export function openModal(h) {
  const box = $('#mbox');
  const bg = $('#mbg');
  if (!box || !bg) return;
  box.innerHTML = h;
  bg.hidden = false;
}

export function closeModal() {
  const box = $('#mbox');
  const bg = $('#mbg');
  if (bg) bg.hidden = true;
  if (box) box.innerHTML = '';
}

export function printDoc(modal) {
  if (modal) document.body.classList.add('pm');
  window.print();
  setTimeout(() => document.body.classList.remove('pm'), 400);
}

export function downloadCSV(filename, headers, rows) {
  const escCsv = val => {
    const s = String(val == null ? '' : val);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const lines = [headers.map(escCsv).join(','), ...rows.map(r => r.map(escCsv).join(','))];
  const csv = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}
