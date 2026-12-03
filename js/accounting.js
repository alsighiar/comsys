import { EV } from './constants.js';
import { db, cur, L, save } from './store.js';
import { requirePermission } from './auth.js';
import { today, money, toast, r2, fm, pad, norm } from './utils.js';

export const AC = c => db.accounts.find(a => a.c === c);
export const AN = c => { const a = AC(c); return a ? a.c + ' - ' + a.n : c; };

export function sumsPred(fn) {
  const m = {};
  for (const e of db.entries) {
    if (!fn(e)) continue;
    for (const l of e.lines) {
      const o = m[l.acc] || (m[l.acc] = { dr: 0, cr: 0 });
      o.dr += l.dr;
      o.cr += l.cr;
    }
  }
  return m;
}

export const sumsRange = (f, t) => sumsPred(e => (!f || e.date >= f) && (!t || e.date <= t));
export const dc = (m, c) => { const o = m[c]; return o ? r2(o.dr - o.cr) : 0; };
export const cd = (m, c) => { const o = m[c]; return o ? r2(o.cr - o.dr) : 0; };
export const bl = (m, c) => { const a = AC(c); return a && a.s === 'cr' ? cd(m, c) : dc(m, c); };
export const netInc = m => r2(db.accounts.filter(a => a.t === 'revenue' || a.t === 'expense').reduce((s, a) => s + cd(m, a.c), 0));

export function partyBal(acc, party) {
  const target = norm(party);
  if (!target) return 0;
  let b = 0;
  for (const e of db.entries) {
    for (const l of e.lines) {
      if (l.acc === acc && norm(l.party) === target) b += l.dr - l.cr;
    }
  }
  return r2(b);
}

export function postEntry(type, d, extra) {
  const meta = EV[type] || {};
  const perm = (extra && extra.skipPermCheck) ? null : (meta.p || 'manual');
  if (perm) requirePermission(perm, meta.t || 'ترحيل قيد');

  const lines = (d.lines || [])
    .filter(l => (l.dr || 0) || (l.cr || 0))
    .map(l => ({ acc: l.acc, dr: r2(l.dr || 0), cr: r2(l.cr || 0), party: (l.party || '').trim() }));

  const dr = r2(lines.reduce((s, l) => s + l.dr, 0));
  const cr = r2(lines.reduce((s, l) => s + l.cr, 0));
  if (dr !== cr || dr <= 0) {
    throw new Error('القيد المحاسبي غير متوازن أو قيمته صفر');
  }

  const c = db.counters;
  c.je++;
  c[type] = (c[type] || 0) + 1;
  const e = Object.assign({
    id: c.je,
    no: c.je,
    ref: (meta.pf || 'JV') + '-' + pad(c[type], 5),
    type,
    date: d.date || today(),
    desc: d.desc || meta.t || 'قيد محاسبي',
    lines,
    items: d.items || null,
    party: (d.party || '').trim(),
    sum: d.sum || null,
    payAcc: d.payAcc || '',
    user: cur ? cur.name : 'النظام',
    ts: Date.now(),
    reversed: false,
    reversalOf: null
  }, extra || {});

  delete e.skipPermCheck;
  db.entries.push(e);
  L('تسجيل ' + (meta.t || 'قيد') + ' رقم ' + e.ref + ' بقيمة ' + money(dr));
  save();
  return e;
}

export function reverseEntry(id, canAccess, afterReverse, reasonText) {
  requirePermission('reverse', 'عكس قيد محاسبي');
  const o = db.entries.find(x => x.id === id);
  if (!o || o.reversed || o.reversalOf) return null;
  const why = reasonText !== undefined ? reasonText : prompt('سبب إلغاء هذا القيد؟ (سيُسجَّل قيد عكسي ولا يُحذف الأصل)');
  if (!why || !why.trim()) return null;

  const e = postEntry(o.type, {
    date: today(),
    desc: 'عكس القيد رقم ' + o.no + ' (' + o.ref + ') - ' + why.trim(),
    party: o.party,
    lines: o.lines.map(l => ({ acc: l.acc, dr: l.cr, cr: l.dr, party: l.party }))
  }, { reversalOf: o.id, skipPermCheck: true });

  o.reversed = true;
  L('إلغاء القيد رقم ' + o.no + ' بقيد عكسي رقم ' + e.no + ' - ' + why.trim());
  save();
  toast('تم إلغاء القيد بقيد عكسي رقم ' + e.no);
  if (afterReverse) afterReverse();
  return e;
}

export function negCheck(lines) {
  const m = sumsPred(() => true);
  const out = [];
  [['1000', 'الخزنة'], ['1010', 'البنك'], ['1200', 'المخزون']].forEach(([c, n]) => {
    let d = 0;
    lines.forEach(l => { if (l.acc === c) d += l.dr - l.cr; });
    if (d < 0) {
      const nb = r2(dc(m, c) + d);
      if (nb < 0) out.push('تنبيه: رصيد ' + n + ' سيصبح سالباً (' + fm(nb) + ').');
    }
  });
  lines.forEach(l => {
    if (l.party && l.acc === '1100' && l.cr > 0) {
      const b = partyBal('1100', l.party);
      if (l.cr > b) out.push('تنبيه: المبلغ أكبر من رصيد العميل "' + l.party + '" (' + fm(b) + ').');
    }
    if (l.party && l.acc === '2000' && l.dr > 0) {
      const b = -partyBal('2000', l.party);
      if (l.dr > b) out.push('تنبيه: المبلغ أكبر من المستحق للمورد "' + l.party + '" (' + fm(b) + ').');
    }
  });
  return out;
}

/* ========== مولدات القيود المزدوجة التلقائية ========== */
export function buildSaleLines({ payAcc, party, sub, vat, total, cogs }) {
  const lines = [];
  if (total <= 0) return lines;
  lines.push({ acc: payAcc, dr: r2(total), cr: 0, party: payAcc === '1100' ? party : '' });
  lines.push({ acc: '4000', dr: 0, cr: r2(sub), party: '' });
  if (vat > 0) lines.push({ acc: '2100', dr: 0, cr: r2(vat), party: '' });
  const effectiveCogs = cogs > 0 ? r2(cogs) : r2(sub * ((db.settings.costPct || 0) / 100));
  if (effectiveCogs > 0) {
    lines.push({ acc: '5000', dr: effectiveCogs, cr: 0, party: '' });
    lines.push({ acc: '1200', dr: 0, cr: effectiveCogs, party: '' });
  }
  return lines;
}

export function buildPurchaseLines({ payAcc, party, sub, vat, total }) {
  const lines = [];
  if (total <= 0) return lines;
  lines.push({ acc: '1200', dr: r2(sub), cr: 0, party: '' });
  if (vat > 0) lines.push({ acc: '1400', dr: r2(vat), cr: 0, party: '' });
  lines.push({ acc: payAcc, dr: 0, cr: r2(total), party: payAcc === '2000' ? party : '' });
  return lines;
}

export function buildSaleReturnLines({ settleAcc, party, sub, vat, total, cogs }) {
  const lines = [];
  if (total <= 0) return lines;
  lines.push({ acc: '4100', dr: r2(sub), cr: 0, party });
  if (vat > 0) lines.push({ acc: '2100', dr: r2(vat), cr: 0, party: '' });
  lines.push({ acc: settleAcc, dr: 0, cr: r2(total), party: settleAcc === '1100' ? party : '' });
  if (cogs > 0) {
    lines.push({ acc: '1200', dr: r2(cogs), cr: 0, party: '' });
    lines.push({ acc: '5000', dr: 0, cr: r2(cogs), party: '' });
  }
  return lines;
}

export function buildPurchaseReturnLines({ settleAcc, party, sub, vat, total }) {
  const lines = [];
  if (total <= 0) return lines;
  lines.push({ acc: settleAcc, dr: r2(total), cr: 0, party: settleAcc === '2000' ? party : '' });
  lines.push({ acc: '1200', dr: 0, cr: r2(sub), party });
  if (vat > 0) lines.push({ acc: '1400', dr: 0, cr: r2(vat), party: '' });
  return lines;
}

export function buildStockAdjustLines({ direction, amount }) {
  const val = r2(amount);
  if (val <= 0) return [];
  if (direction === 'in') {
    return [
      { acc: '1200', dr: val, cr: 0, party: '' },
      { acc: '4200', dr: 0, cr: val, party: '' }
    ];
  }
  return [
    { acc: '5600', dr: val, cr: 0, party: '' },
    { acc: '1200', dr: 0, cr: val, party: '' }
  ];
}

export function buildPayrollLines({ payAcc, totalNet, party }) {
  const val = r2(totalNet);
  if (val <= 0) return [];
  return [
    { acc: '5100', dr: val, cr: 0, party: '' },
    { acc: payAcc, dr: 0, cr: val, party: payAcc === '2210' ? (party || 'الموظفون') : '' }
  ];
}

/* ========== كشوف الحسابات وأعمار الديون ========== */
export function getPartyStatement(acc, partyName, fromDate = '', toDate = '') {
  const target = norm(partyName);
  const normalCr = acc === '2000';
  let openBal = 0;
  const rows = [];

  for (const e of db.entries) {
    for (const l of e.lines) {
      if (l.acc !== acc || norm(l.party) !== target) continue;
      const delta = normalCr ? (l.cr - l.dr) : (l.dr - l.cr);
      if (fromDate && e.date < fromDate) {
        openBal = r2(openBal + delta);
        continue;
      }
      if (toDate && e.date > toDate) continue;
      rows.push({
        entryId: e.id,
        ref: e.ref,
        date: e.date,
        type: e.type,
        desc: e.desc,
        dr: l.dr,
        cr: l.cr,
        delta,
        reversed: e.reversed,
        reversalOf: e.reversalOf
      });
    }
  }

  let running = openBal;
  for (const r of rows) {
    running = r2(running + r.delta);
    r.balance = running;
  }

  return { openBal, closingBal: running, rows };
}

export function computeAging(acc, asOfDate = today()) {
  const isSupplier = acc === '2000';
  const asOfMs = new Date(asOfDate + 'T00:00:00').getTime();
  const byParty = new Map();

  for (const e of db.entries) {
    if (e.reversed || e.reversalOf) continue;
    if (asOfDate && e.date > asOfDate) continue;
    for (const l of e.lines) {
      if (l.acc !== acc || !l.party) continue;
      const key = norm(l.party);
      if (!byParty.has(key)) {
        byParty.set(key, { name: l.party, charges: [], payments: 0 });
      }
      const rec = byParty.get(key);
      const chargeAmt = isSupplier ? l.cr : l.dr;
      const payAmt = isSupplier ? l.dr : l.cr;
      if (chargeAmt > 0) rec.charges.push({ date: e.date, amt: r2(chargeAmt) });
      if (payAmt > 0) rec.payments = r2(rec.payments + payAmt);
    }
  }

  const out = [];
  for (const rec of byParty.values()) {
    rec.charges.sort((a, b) => a.date.localeCompare(b.date));
    let remPay = rec.payments;
    const buckets = { b0_30: 0, b31_60: 0, b61_90: 0, b90_plus: 0 };

    for (const ch of rec.charges) {
      let unpaid = ch.amt;
      if (remPay > 0) {
        const applied = Math.min(unpaid, remPay);
        unpaid = r2(unpaid - applied);
        remPay = r2(remPay - applied);
      }
      if (unpaid <= 0) continue;
      const dMs = new Date(ch.date + 'T00:00:00').getTime();
      const days = Math.max(0, Math.floor((asOfMs - dMs) / 86400000));
      if (days <= 30) buckets.b0_30 = r2(buckets.b0_30 + unpaid);
      else if (days <= 60) buckets.b31_60 = r2(buckets.b31_60 + unpaid);
      else if (days <= 90) buckets.b61_90 = r2(buckets.b61_90 + unpaid);
      else buckets.b90_plus = r2(buckets.b90_plus + unpaid);
    }

    const totalDue = r2(buckets.b0_30 + buckets.b31_60 + buckets.b61_90 + buckets.b90_plus);
    const creditAdvance = r2(remPay);
    if (totalDue > 0 || creditAdvance > 0) {
      out.push({
        name: rec.name,
        ...buckets,
        total: r2(totalDue - creditAdvance),
        creditAdvance
      });
    }
  }

  out.sort((a, b) => b.total - a.total);
  return out;
}
