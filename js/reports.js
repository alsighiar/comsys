import { CASH, CF, EV, TYPES } from './constants.js';
import { db } from './store.js';
import { hasPermission, requirePermission } from './auth.js';
import { AC, AN, sumsPred, sumsRange, dc, cd, bl, netInc, partyBal, computeAging } from './accounting.js';
import { listLowStockProducts, getInventoryValuation } from './inventory.js';
import { esc, r2, money, fm, today, fd, dstr, downloadCSV, toast } from './utils.js';

let FT = '';
let INV_FILTER_PROD = '';
let DASH_MONTHS = 6;
const F = { from: today().slice(0, 4) + '-01-01', to: today() };

export function setReportPeriod(key, value) { F[key] = value; }
export function setReportType(value) {
  const tabs = allowedReportTabs();
  const target = tabs.find(t => t.id === value);
  if (target) FT = value;
  else if (tabs.length) FT = tabs[0].id;
}
export function setInvFilterProd(value) { INV_FILTER_PROD = value; }
export function setDashMonths(value) { DASH_MONTHS = Number(value) || 6; }
export function getReportState() { return { FT, F, INV_FILTER_PROD, DASH_MONTHS }; }

function allowedReportTabs() {
  const tabs = [
    { id: 'sales_rep', t: 'تقرير المبيعات', p: 'reports_sales' },
    { id: 'pur_rep', t: 'تقرير المشتريات', p: 'reports_purchases' },
    { id: 'exp_rep', t: 'تقرير المصروفات', p: 'reports_financial' },
    { id: 'is', t: 'الأرباح والخسائر', p: 'reports_financial' },
    { id: 'pay_rep', t: 'تقرير المرتبات', p: 'reports_financial' },
    { id: 'inv_rep', t: 'تقرير المخزون', p: 'reports_inventory' },
    { id: 'aging', t: 'أعمار الديون والسيولة', p: 'reports_cash' },
    { id: 'bs', t: 'المركز المالي', p: 'reports_financial' },
    { id: 'tb', t: 'ميزان المراجعة', p: 'reports_financial' },
    { id: 'cf', t: 'التدفقات النقدية', p: 'reports_cash' }
  ];
  return tabs.filter(x => hasPermission(x.p));
}

function getMonthKeys(count) {
  const keys = [];
  const now = new Date();
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    keys.push(dstr(d).slice(0, 7));
  }
  return keys;
}

function monthLabelAr(ym) {
  const [y, m] = ym.split('-');
  const names = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  return (names[Number(m) - 1] || m) + ' ' + y.slice(2);
}

function computePnL(m) {
  const grossSales = cd(m, '4000');
  const salesReturns = dc(m, '4100');
  const netSales = r2(grossSales - salesReturns);
  const cogs = dc(m, '5000');
  const grossProfit = r2(netSales - cogs);
  const otherRev = cd(m, '4200');
  const payrollExp = dc(m, '5100');
  const opExps = db.accounts
    .filter(a => a.t === 'expense' && a.c !== '5000' && a.c !== '5100')
    .map(a => ({ acc: a, amt: dc(m, a.c) }));
  const otherExpTotal = r2(opExps.reduce((s, x) => s + x.amt, 0));
  const totalOpExp = r2(payrollExp + otherExpTotal);
  const netProfit = r2(grossProfit + otherRev - totalOpExp);
  return { grossSales, salesReturns, netSales, cogs, grossProfit, otherRev, payrollExp, opExps, otherExpTotal, totalOpExp, netProfit };
}

/* ========== لوحة التحكم ========== */
export function viewDash() {
  requirePermission('dash', 'عرض لوحة التحكم');
  const all = sumsPred(() => true);
  const periodM = sumsRange(F.from, F.to);
  const pnl = computePnL(periodM);
  const cashAll = r2(dc(all, '1000') + dc(all, '1010'));
  const invVal = getInventoryValuation();
  const invGL = dc(all, '1200');
  const arAll = dc(all, '1100');
  const apAll = cd(all, '2000');
  const lowStock = listLowStockProducts();
  const openQuotes = db.quotes.filter(q => q.status === 'open').length;
  const openPOs = db.purchaseOrders.filter(p => p.status === 'pending' || p.status === 'approved').length;

  const months = getMonthKeys(DASH_MONTHS);
  const monthlyData = months.map(ym => {
    const mm = sumsPred(e => !e.reversed && !e.reversalOf && e.date && e.date.startsWith(ym));
    const sales = r2(cd(mm, '4000') - dc(mm, '4100'));
    const purchases = db.entries
      .filter(e => !e.reversed && !e.reversalOf && e.type === 'purchase' && e.date && e.date.startsWith(ym))
      .reduce((s, e) => s + (e.sum ? e.sum.sub : e.lines.filter(l => l.acc === '1200').reduce((x, l) => x + l.dr, 0)), 0);
    const expenses = r2(db.accounts.filter(a => a.t === 'expense' && a.c !== '5000').reduce((s, a) => s + dc(mm, a.c), 0));
    return { ym, label: monthLabelAr(ym), sales: Math.max(0, sales), purchases: r2(purchases), expenses: Math.max(0, expenses) };
  });

  const topItemsMap = new Map();
  for (const e of db.entries) {
    if (e.reversed || e.reversalOf || e.type !== 'sale' || !Array.isArray(e.items)) continue;
    if (F.from && e.date < F.from) continue;
    if (F.to && e.date > F.to) continue;
    for (const it of e.items) {
      const key = it.productId || it.name;
      const prev = topItemsMap.get(key) || { name: it.name, unit: it.unit || '', qty: 0, total: 0 };
      prev.qty = r2(prev.qty + (it.qty || 0));
      prev.total = r2(prev.total + (it.total || 0));
      topItemsMap.set(key, prev);
    }
  }
  const topItems = Array.from(topItemsMap.values()).sort((a, b) => b.total - a.total).slice(0, 5);
  const recent = db.entries.slice(-8).reverse();

  return `
    <div class="card no-print" style="padding:14px 18px;margin-bottom:16px">
      <div class="bar" style="margin:0;align-items:center">
        <div style="display:flex;align-items:center;gap:8px;font-weight:700"><i class="fa-solid fa-calendar-days" style="color:var(--p)"></i> فترة التحليل:</div>
        <div class="f"><label>من</label><input type="date" value="${F.from}" data-action="set-period" data-period="from"></div>
        <div class="f"><label>إلى</label><input type="date" value="${F.to}" data-action="set-period" data-period="to"></div>
        <div class="f"><label>نطاق الرسم</label>
          <select data-action="set-dash-months">
            <option value="6" ${DASH_MONTHS === 6 ? 'selected' : ''}>آخر 6 أشهر</option>
            <option value="12" ${DASH_MONTHS === 12 ? 'selected' : ''}>آخر 12 شهراً</option>
          </select>
        </div>
        <span class="sp"></span>
        ${hasPermission('add_sale') ? `<button class="btn pri sm" data-action="quick-route" data-target-route="sales"><i class="fa-solid fa-cart-plus"></i> فاتورة مبيعات</button>` : ''}
        ${hasPermission('add_purchase') ? `<button class="btn sec sm" data-action="quick-route" data-target-route="purchases"><i class="fa-solid fa-truck-ramp-box"></i> فاتورة شراء</button>` : ''}
      </div>
    </div>

    <div class="grid">
      <div class="kpi">
        <span class="kpi-icon"><i class="fa-solid fa-sack-dollar" aria-hidden="true"></i></span>
        <small>صافي المبيعات (للفترة)</small>
        <b>${fm(pnl.netSales)}</b>
        <small>مجمل الربح: ${fm(pnl.grossProfit)} ${esc(db.settings.cur)}</small>
      </div>
      ${hasPermission('reports_financial') ? `
      <div class="kpi">
        <span class="kpi-icon"><i class="fa-solid fa-chart-line" aria-hidden="true"></i></span>
        <small>صافي الربح الفعلي (للفترة)</small>
        <b style="color:${pnl.netProfit >= 0 ? 'var(--grn)' : 'var(--red)'}">${fm(pnl.netProfit)}</b>
        <small>المصروفات والمرتبات: ${fm(pnl.totalOpExp)}</small>
      </div>` : ''}
      <div class="kpi">
        <span class="kpi-icon"><i class="fa-solid fa-wallet" aria-hidden="true"></i></span>
        <small>السيولة (الخزنة + البنك)</small>
        <b>${fm(cashAll)}</b>
        <small>خزنة: ${fm(dc(all, '1000'))} | بنك: ${fm(dc(all, '1010'))}</small>
      </div>
      <div class="kpi">
        <span class="kpi-icon"><i class="fa-solid fa-boxes-stacked" aria-hidden="true"></i></span>
        <small>قيمة مخزون الدهانات</small>
        <b>${fm(invVal.totalCost || invGL)}</b>
        <small>${db.products.length} صنف | نواقص: <span style="color:${lowStock.length ? 'var(--red)' : 'var(--grn)'};font-weight:700">${lowStock.length}</span></small>
      </div>
      <div class="kpi">
        <span class="kpi-icon"><i class="fa-solid fa-users" aria-hidden="true"></i></span>
        <small>ذمم العملاء والموردين</small>
        <b>${fm(arAll)}</b>
        <small>علينا للموردين: ${fm(apAll)}</small>
      </div>
    </div>

    <div class="dash-charts">
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px">
          <h3><i class="fa-solid fa-chart-column"></i> مقارنة المبيعات والمشتريات والمصروفات</h3>
          <div class="chart-legend">
            <span><i style="background:#059669"></i> المبيعات</span>
            <span><i style="background:#2563eb"></i> المشتريات</span>
            <span><i style="background:#f59e0b"></i> المصروفات</span>
          </div>
        </div>
        ${renderMonthlySVGChart(monthlyData)}
      </div>

      <div class="card">
        <h3><i class="fa-solid fa-award"></i> الأصناف الأكثر مبيعاً</h3>
        ${topItems.length ? renderTopItemsBars(topItems) : `<p class="mu" style="padding:24px 0;text-align:center">لم تُسجَّل مبيعات أصناف في الفترة المحددة بعد.</p>`}
        <hr style="border:0;border-top:1px solid var(--bd);margin:16px 0">
        <h3><i class="fa-solid fa-bell"></i> تنبيهات التشغيل والمخزون</h3>
        <div class="alerts-stack">
          ${lowStock.length ? `<div class="hint" style="margin:0">يوجد <b>${lowStock.length}</b> صنف وصل لحد الطلب أو نفد رصيده (${lowStock.slice(0, 3).map(p => esc(p.name)).join('، ')}${lowStock.length > 3 ? '...' : ''}).</div>` : `<div class="ok-note"><i class="fa-solid fa-circle-check"></i> جميع أرصدة الدهانات في مستوى آمن.</div>`}
          <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:8px">
            <span class="bd ${openQuotes ? 'wn' : 'ok'}">عروض أسعار مفتوحة: ${openQuotes}</span>
            <span class="bd ${openPOs ? 'wn' : 'ok'}">أوامر شراء قيد التنفيذ: ${openPOs}</span>
          </div>
        </div>
      </div>
    </div>

    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px">
        <h3><i class="fa-solid fa-clock-rotate-left"></i> أحدث الحركات والعمليات المسجلة</h3>
        ${hasPermission('reports') ? `<button class="btn sec sm" data-action="quick-route" data-target-route="reports"><i class="fa-solid fa-chart-pie"></i> مركز التقارير التحليلية</button>` : ''}
      </div>
      <div class="tw">
        <table class="t">
          <thead><tr><th>#</th><th>المرجع</th><th>التاريخ</th><th>العملية</th><th>البيان</th><th>الطرف</th><th class="num">القيمة</th><th>الحالة</th><th>المستند</th></tr></thead>
          <tbody>
            ${recent.length ? recent.map(e => {
              const tot = e.lines.reduce((s, l) => s + l.dr, 0);
              return `<tr class="${e.reversed ? 'rev' : ''}">
                <td>${e.no}</td><td>${esc(e.ref)}</td><td>${fd(e.date)}</td>
                <td>${esc((EV[e.type] || {}).t || e.type)}</td><td>${esc(e.desc)}</td><td>${esc(e.party || '—')}</td>
                <td class="num">${money(tot)}</td>
                <td>${e.reversed ? '<span class="bd no">ملغى بعكسي</span>' : (e.reversalOf ? '<span class="bd wn">قيد عكسي</span>' : '<span class="bd ok">معتمد</span>')}</td>
                <td><button class="btn sec sm" data-action="view-voucher" data-entry-id="${e.id}">عرض</button></td>
              </tr>`;
            }).join('') : `<tr><td colspan="9" class="mu" style="text-align:center">لا توجد حركات مسجلة بعد.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderMonthlySVGChart(data) {
  const maxVal = Math.max(100, ...data.flatMap(d => [d.sales, d.purchases, d.expenses]));
  const w = 680, h = 230, padL = 48, padR = 16, padT = 18, padB = 38;
  const cw = w - padL - padR;
  const ch = h - padT - padB;
  const groupW = cw / data.length;
  const barW = Math.min(18, Math.max(8, (groupW - 14) / 3));

  const gridLines = [0, 0.25, 0.5, 0.75, 1].map(ratio => {
    const y = padT + ch - ratio * ch;
    const val = Math.round(maxVal * ratio);
    return `<line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" stroke="#e2e8f0" stroke-dasharray="3 3"/>
            <text x="${padL - 6}" y="${y + 4}" text-anchor="end" font-size="10" fill="#64748b">${val >= 1000 ? (val / 1000).toFixed(1) + 'k' : val}</text>`;
  }).join('');

  const bars = data.map((d, idx) => {
    const cx = padL + idx * groupW + groupW / 2;
    const sH = (d.sales / maxVal) * ch;
    const pH = (d.purchases / maxVal) * ch;
    const eH = (d.expenses / maxVal) * ch;
    const x1 = cx - barW * 1.6;
    const x2 = cx - barW * 0.5;
    const x3 = cx + barW * 0.6;
    return `
      <g>
        <rect x="${x1}" y="${padT + ch - sH}" width="${barW}" height="${Math.max(2, sH)}" rx="3" fill="#059669"><title>المبيعات (${d.label}): ${money(d.sales)}</title></rect>
        <rect x="${x2}" y="${padT + ch - pH}" width="${barW}" height="${Math.max(2, pH)}" rx="3" fill="#2563eb"><title>المشتريات (${d.label}): ${money(d.purchases)}</title></rect>
        <rect x="${x3}" y="${padT + ch - eH}" width="${barW}" height="${Math.max(2, eH)}" rx="3" fill="#f59e0b"><title>المصروفات (${d.label}): ${money(d.expenses)}</title></rect>
        <text x="${cx}" y="${h - 14}" text-anchor="middle" font-size="10.5" fill="#475569">${esc(d.label)}</text>
      </g>
    `;
  }).join('');

  return `<div class="svg-wrap"><svg viewBox="0 0 ${w} ${h}" role="img" aria-label="رسم بياني للمبيعات والمشتريات والمصروفات">${gridLines}${bars}</svg></div>`;
}

function renderTopItemsBars(items) {
  const maxTot = Math.max(1, ...items.map(i => i.total));
  return items.map(it => {
    const pct = Math.min(100, Math.round((it.total / maxTot) * 100));
    return `
      <div class="hbar-row">
        <div class="hbar-head"><span>${esc(it.name)} <small class="mu">(${money(it.qty)} ${esc(it.unit)})</small></span><b class="num">${money(it.total)}</b></div>
        <div class="hbar-track"><span style="width:${pct}%"></span></div>
      </div>
    `;
  }).join('');
}

/* ========== مركز التقارير التحليلية والقوائم المالية ========== */
export function viewReports() {
  const tabs = allowedReportTabs();
  if (!tabs.length) {
    requirePermission('reports', 'عرض التقارير');
  }
  if (!tabs.some(t => t.id === FT)) FT = tabs[0].id;

  const activeTab = tabs.find(t => t.id === FT) || tabs[0];
  requirePermission(activeTab.p, activeTab.t);

  const m = sumsRange(F.from, F.to);
  const all = sumsPred(e => !F.to || e.date <= F.to);
  const net = netInc(m);

  let body = '';
  if (FT === 'sales_rep') body = renderSalesReport();
  else if (FT === 'pur_rep') body = renderPurchasesReport();
  else if (FT === 'exp_rep') body = renderExpensesReport(m);
  else if (FT === 'is') body = renderIS(m);
  else if (FT === 'pay_rep') body = renderPayrollReport();
  else if (FT === 'inv_rep') body = renderInventoryReport();
  else if (FT === 'aging') body = renderAgingAndLiquidityReport(all);
  else if (FT === 'bs') body = renderBS(all, net);
  else if (FT === 'tb') body = renderTB(m);
  else if (FT === 'cf') body = renderCF();

  return `
    <div class="card no-print">
      <div class="bar">
        <div class="tabs">
          ${tabs.map(t => `<button class="${FT === t.id ? 'on' : ''}" data-action="report" data-report="${t.id}">${esc(t.t)}</button>`).join('')}
        </div>
      </div>
      <div class="bar" style="margin-bottom:0">
        <div class="f"><label>من تاريخ</label><input type="date" value="${F.from}" data-action="set-period" data-period="from"></div>
        <div class="f"><label>إلى تاريخ</label><input type="date" value="${F.to}" data-action="set-period" data-period="to"></div>
        ${FT === 'inv_rep' ? `
          <div class="f" style="min-width:220px"><label>تصفية حركة صنف محدد</label>
            <select data-action="inv-filter-prod">
              <option value="">كل الأصناف</option>
              ${db.products.map(p => `<option value="${p.id}" ${String(INV_FILTER_PROD) === String(p.id) ? 'selected' : ''}>${esc(p.name)} (${esc(p.unit)})</option>`).join('')}
            </select>
          </div>` : ''}
        <span class="sp"></span>
        <button class="btn sec" data-action="export-report-csv"><i class="fa-solid fa-file-csv"></i> تصدير CSV / Excel</button>
        <button class="btn pri" data-action="print-report"><i class="fa-solid fa-print"></i> طباعة التقرير</button>
      </div>
    </div>
    <div class="card stmt wide-stmt">
      <div class="sh">
        <h2>${esc(db.settings.store)} — ${esc(activeTab.t)}</h2>
        <p class="mu">الفترة من ${fd(F.from)} إلى ${fd(F.to)} — العملة: ${esc(db.settings.cur)}</p>
      </div>
      ${body}
    </div>
  `;
}

function filterEntriesByPeriod(type) {
  return db.entries.filter(e =>
    !e.reversed && !e.reversalOf && e.type === type &&
    (!F.from || e.date >= F.from) && (!F.to || e.date <= F.to)
  );
}

/* 1. تقرير المبيعات */
function getSalesReportData() {
  const sales = filterEntriesByPeriod('sale');
  const returns = filterEntriesByPeriod('sale_return');
  let grossTotal = 0, cashSales = 0, bankSales = 0, creditSales = 0, totalCogs = 0;
  const byItem = new Map();
  const byCustomer = new Map();

  for (const s of sales) {
    const invTotal = s.sum ? s.sum.total : s.lines.filter(l => ['1000', '1010', '1100'].includes(l.acc)).reduce((a, l) => a + l.dr, 0);
    const invSub = s.sum ? s.sum.sub : cd({ '4000': { cr: s.lines.filter(l => l.acc === '4000').reduce((a, l) => a + l.cr, 0), dr: 0 } }, '4000');
    const cogs = s.sum && s.sum.cogs ? s.sum.cogs : s.lines.filter(l => l.acc === '5000').reduce((a, l) => a + l.dr, 0);
    grossTotal = r2(grossTotal + invTotal);
    totalCogs = r2(totalCogs + cogs);

    if (s.payAcc === '1000' || s.lines.some(l => l.acc === '1000' && l.dr > 0)) cashSales = r2(cashSales + invTotal);
    else if (s.payAcc === '1010' || s.lines.some(l => l.acc === '1010' && l.dr > 0)) bankSales = r2(bankSales + invTotal);
    else creditSales = r2(creditSales + invTotal);

    const cust = s.party || 'عميل نقدي / معرض';
    const cRec = byCustomer.get(cust) || { name: cust, count: 0, total: 0 };
    cRec.count++;
    cRec.total = r2(cRec.total + invTotal);
    byCustomer.set(cust, cRec);

    if (Array.isArray(s.items)) {
      for (const it of s.items) {
        const key = it.productId || it.name;
        const iRec = byItem.get(key) || { name: it.name, unit: it.unit || '', colorCode: it.colorCode || '', qty: 0, total: 0 };
        iRec.qty = r2(iRec.qty + (it.qty || 0));
        iRec.total = r2(iRec.total + (it.total || 0));
        byItem.set(key, iRec);
      }
    }
  }
  const retTotal = r2(returns.reduce((a, r) => a + (r.sum ? r.sum.total : r.lines.reduce((x, l) => x + l.dr, 0)), 0));
  return {
    sales, returns, grossTotal, retTotal, netSales: r2(grossTotal - retTotal),
    cashSales, bankSales, creditSales, totalCogs,
    topItems: Array.from(byItem.values()).sort((a, b) => b.total - a.total),
    customers: Array.from(byCustomer.values()).sort((a, b) => b.total - a.total)
  };
}

function renderSalesReport() {
  const d = getSalesReportData();
  return `
    <div class="grid" style="margin-bottom:16px">
      <div class="kpi"><small>إجمالي الفواتير (${d.sales.length})</small><b>${money(d.grossTotal)}</b><small>نقدي: ${money(d.cashSales)} | بنك: ${money(d.bankSales)}</small></div>
      <div class="kpi"><small>المبيعات الآجلة</small><b>${money(d.creditSales)}</b><small>مرتجعات (${d.returns.length}): ${money(d.retTotal)}</small></div>
      <div class="kpi"><small>صافي المبيعات شامل الضريبة</small><b>${money(d.netSales)}</b><small>تكلفة البضاعة المباعة: ${money(d.totalCogs)}</small></div>
    </div>

    <h3>الأصناف الأكثر مبيعاً</h3>
    <div class="tw" style="margin-bottom:16px">
      <table class="t">
        <thead><tr><th>الصنف</th><th>كود اللون</th><th>الوحدة</th><th class="num">الكمية المباعة</th><th class="num">إجمالي القيمة</th></tr></thead>
        <tbody>
          ${d.topItems.length ? d.topItems.map(it => `<tr><td>${esc(it.name)}</td><td>${esc(it.colorCode || '—')}</td><td>${esc(it.unit || '—')}</td><td class="num">${money(it.qty)}</td><td class="num">${money(it.total)}</td></tr>`).join('') : `<tr><td colspan="5" class="mu" style="text-align:center">لا توجد مبيعات أصناف في الفترة</td></tr>`}
        </tbody>
      </table>
    </div>

    <h3>تحليل المبيعات حسب العملاء</h3>
    <div class="tw" style="margin-bottom:16px">
      <table class="t">
        <thead><tr><th>العميل</th><th class="num">عدد الفواتير</th><th class="num">إجمالي المبيعات</th><th class="num">الرصيد القائم حالياً</th></tr></thead>
        <tbody>
          ${d.customers.length ? d.customers.map(c => `<tr><td>${esc(c.name)}</td><td class="num">${c.count}</td><td class="num">${money(c.total)}</td><td class="num">${c.name === 'عميل نقدي / معرض' ? '0.00' : fm(partyBal('1100', c.name))}</td></tr>`).join('') : `<tr><td colspan="4" class="mu" style="text-align:center">لا توجد مبيعات في الفترة</td></tr>`}
        </tbody>
      </table>
    </div>

    <h3>سجل فواتير المبيعات</h3>
    <div class="tw">
      <table class="t">
        <thead><tr><th>المرجع</th><th>التاريخ</th><th>العميل</th><th>البيان</th><th class="num">الإجمالي</th></tr></thead>
        <tbody>
          ${d.sales.length ? d.sales.map(s => {
            const tot = s.sum ? s.sum.total : s.lines.filter(l => ['1000', '1010', '1100'].includes(l.acc)).reduce((a, l) => a + l.dr, 0);
            return `<tr><td>${esc(s.ref)}</td><td>${fd(s.date)}</td><td>${esc(s.party || 'نقدي')}</td><td>${esc(s.desc)}</td><td class="num">${money(tot)}</td></tr>`;
          }).join('') : `<tr><td colspan="5" class="mu" style="text-align:center">لا توجد فواتير مبيعات</td></tr>`}
        </tbody>
      </table>
    </div>
  `;
}

/* 2. تقرير المشتريات */
function getPurchasesReportData() {
  const purchases = filterEntriesByPeriod('purchase');
  const returns = filterEntriesByPeriod('purchase_return');
  let grossTotal = 0, cashPur = 0, creditPur = 0;
  const bySupplier = new Map();

  for (const p of purchases) {
    const tot = p.sum ? p.sum.total : p.lines.filter(l => ['1000', '1010', '2000'].includes(l.acc)).reduce((a, l) => a + l.cr, 0);
    grossTotal = r2(grossTotal + tot);
    if (p.payAcc === '2000' || p.lines.some(l => l.acc === '2000' && l.cr > 0)) creditPur = r2(creditPur + tot);
    else cashPur = r2(cashPur + tot);

    const sup = p.party || 'مورد نقدي';
    const rec = bySupplier.get(sup) || { name: sup, count: 0, total: 0 };
    rec.count++;
    rec.total = r2(rec.total + tot);
    bySupplier.set(sup, rec);
  }
  const retTotal = r2(returns.reduce((a, r) => a + (r.sum ? r.sum.total : r.lines.reduce((x, l) => x + l.dr, 0)), 0));
  return {
    purchases, returns, grossTotal, retTotal, netPurchases: r2(grossTotal - retTotal),
    cashPur, creditPur,
    suppliers: Array.from(bySupplier.values()).sort((a, b) => b.total - a.total)
  };
}

function renderPurchasesReport() {
  const d = getPurchasesReportData();
  return `
    <div class="grid" style="margin-bottom:16px">
      <div class="kpi"><small>إجمالي المشتريات (${d.purchases.length})</small><b>${money(d.grossTotal)}</b><small>نقدي/بنك: ${money(d.cashPur)} | آجل: ${money(d.creditPur)}</small></div>
      <div class="kpi"><small>مرتجعات المشتريات (${d.returns.length})</small><b>${money(d.retTotal)}</b><small>صافي المشتريات: ${money(d.netPurchases)}</small></div>
    </div>

    <h3>المشتريات والمستحقات حسب الموردين</h3>
    <div class="tw" style="margin-bottom:16px">
      <table class="t">
        <thead><tr><th>المورد</th><th class="num">عدد الفواتير</th><th class="num">إجمالي المشتريات</th><th class="num">المستحق الحالي للمورد</th></tr></thead>
        <tbody>
          ${d.suppliers.length ? d.suppliers.map(s => `<tr><td>${esc(s.name)}</td><td class="num">${s.count}</td><td class="num">${money(s.total)}</td><td class="num">${s.name === 'مورد نقدي' ? '0.00' : fm(-partyBal('2000', s.name))}</td></tr>`).join('') : `<tr><td colspan="4" class="mu" style="text-align:center">لا توجد مشتريات في الفترة</td></tr>`}
        </tbody>
      </table>
    </div>

    <h3>سجل فواتير الشراء</h3>
    <div class="tw">
      <table class="t">
        <thead><tr><th>المرجع</th><th>التاريخ</th><th>المورد</th><th>البيان</th><th class="num">الإجمالي</th></tr></thead>
        <tbody>
          ${d.purchases.length ? d.purchases.map(p => {
            const tot = p.sum ? p.sum.total : p.lines.filter(l => ['1000', '1010', '2000'].includes(l.acc)).reduce((a, l) => a + l.cr, 0);
            return `<tr><td>${esc(p.ref)}</td><td>${fd(p.date)}</td><td>${esc(p.party || 'نقدي')}</td><td>${esc(p.desc)}</td><td class="num">${money(tot)}</td></tr>`;
          }).join('') : `<tr><td colspan="5" class="mu" style="text-align:center">لا توجد فواتير شراء</td></tr>`}
        </tbody>
      </table>
    </div>
  `;
}

/* 3. تقرير المصروفات */
function renderExpensesReport(m) {
  const expAccs = db.accounts.filter(a => a.t === 'expense' && a.c !== '5000');
  const rows = expAccs.map(a => ({ acc: a, amt: dc(m, a.c) })).filter(x => x.amt !== 0);
  const total = r2(expAccs.reduce((s, a) => s + dc(m, a.c), 0));
  const expEntries = db.entries.filter(e =>
    !e.reversed && !e.reversalOf && ['expense', 'payroll', 'shortage', 'depreciation'].includes(e.type) &&
    (!F.from || e.date >= F.from) && (!F.to || e.date <= F.to)
  );
  return `
    <h3>ملخص المصروفات التشغيلية والإدارية والنقل والمرتبات</h3>
    <table class="st" style="margin-bottom:16px">
      <tr class="sec"><td colspan="3">البند المحاسبي</td></tr>
      ${rows.length ? rows.map(r => {
        const pct = total > 0 ? ((r.amt / total) * 100).toFixed(1) : '0.0';
        return `<tr class="in"><td>${esc(AN(r.acc.c))}</td><td class="num">${pct}%</td><td class="num">${fm(r.amt)}</td></tr>`;
      }).join('') : `<tr><td colspan="3" class="mu" style="text-align:center">لا توجد مصروفات مسجلة في هذه الفترة</td></tr>`}
      <tr class="grand"><td colspan="2">إجمالي المصروفات التشغيلية والإدارية</td><td class="num">${fm(total)}</td></tr>
    </table>
    <h3>تفاصيل حركات المصروفات</h3>
    <div class="tw">
      <table class="t">
        <thead><tr><th>المرجع</th><th>التاريخ</th><th>البند</th><th>البيان</th><th class="num">القيمة</th></tr></thead>
        <tbody>
          ${expEntries.length ? expEntries.map(e => {
            const val = e.lines.reduce((s, l) => s + l.dr, 0);
            const expLine = e.lines.find(l => AC(l.acc)?.t === 'expense');
            return `<tr><td>${esc(e.ref)}</td><td>${fd(e.date)}</td><td>${esc(expLine ? AN(expLine.acc) : '')}</td><td>${esc(e.desc)}</td><td class="num">${money(val)}</td></tr>`;
          }).join('') : `<tr><td colspan="5" class="mu" style="text-align:center">لا توجد حركات مصروفات</td></tr>`}
        </tbody>
      </table>
    </div>
  `;
}

/* 4. قائمة الأرباح والخسائر */
export function renderIS(m) {
  const p = computePnL(m);
  return `
    <table class="st">
      <tr class="sec"><td colspan="2">أولاً: الإيرادات وتكلفة المبيعات</td></tr>
      <tr class="in"><td>إجمالي إيرادات مبيعات الدهانات (4000)</td><td class="num">${fm(p.grossSales)}</td></tr>
      <tr class="in"><td>يُخصم: مردودات ومسموحات المبيعات (4100)</td><td class="num">${fm(-p.salesReturns)}</td></tr>
      <tr class="sub"><td>صافي المبيعات</td><td class="num">${fm(p.netSales)}</td></tr>
      <tr class="in"><td>يُخصم: تكلفة البضاعة المباعة (5000)</td><td class="num">${fm(-p.cogs)}</td></tr>
      <tr class="sub"><td>مجمل الربح (Gross Profit)</td><td class="num">${fm(p.grossProfit)}</td></tr>

      <tr class="sec"><td colspan="2">ثانياً: المصروفات التشغيلية والإدارية والمرتبات</td></tr>
      <tr class="in"><td>5100 - الرواتب والأجور</td><td class="num">${fm(p.payrollExp)}</td></tr>
      ${p.opExps.map(x => `<tr class="in"><td>${esc(AN(x.acc.c))}</td><td class="num">${fm(x.amt)}</td></tr>`).join('')}
      <tr class="sub"><td>إجمالي المصروفات التشغيلية</td><td class="num">${fm(p.totalOpExp)}</td></tr>

      ${p.otherRev !== 0 ? `<tr class="in"><td>يُضاف: إيرادات أخرى وفروق جرد (4200)</td><td class="num">${fm(p.otherRev)}</td></tr>` : ''}
      <tr class="grand"><td>${p.netProfit >= 0 ? 'صافي الربح الفعلي للفترة' : 'صافي الخسارة للفترة'}</td><td class="num">${fm(p.netProfit)}</td></tr>
    </table>
  `;
}

/* 5. تقرير المرتبات */
function renderPayrollReport() {
  const runs = db.payrollRuns.filter(r => (!F.from || r.date >= F.from) && (!F.to || r.date <= F.to));
  let totBase = 0, totBonus = 0, totDeduct = 0, totNet = 0;
  const flatRows = [];
  for (const run of runs) {
    for (const row of run.rows || []) {
      totBase = r2(totBase + row.base);
      totBonus = r2(totBonus + row.bonus);
      totDeduct = r2(totDeduct + row.deduct);
      totNet = r2(totNet + row.net);
      flatRows.push({ run, row });
    }
  }
  return `
    <div class="grid" style="margin-bottom:16px">
      <div class="kpi"><small>إجمالي الرواتب الأساسية</small><b>${money(totBase)}</b></div>
      <div class="kpi"><small>إجمالي الحوافز والمكافآت</small><b>${money(totBonus)}</b></div>
      <div class="kpi"><small>إجمالي الخصومات والجزاءات</small><b>${money(totDeduct)}</b></div>
      <div class="kpi"><small>صافي المرتبات المستحقة</small><b>${money(totNet)}</b></div>
    </div>
    <div class="tw">
      <table class="t">
        <thead><tr><th>المرجع</th><th>الشهر</th><th>تاريخ الصرف</th><th>الموظف</th><th>المسمى</th><th class="num">الأساسي</th><th class="num">الحوافز</th><th class="num">الخصومات</th><th class="num">صافي المستحق</th><th>الحالة</th></tr></thead>
        <tbody>
          ${flatRows.length ? flatRows.map(({ run, row }) => `
            <tr>
              <td>${esc(run.ref)}</td><td>${esc(run.monthLabel)}</td><td>${fd(run.date)}</td>
              <td>${esc(row.name)}</td><td>${esc(row.jobTitle || '—')}</td>
              <td class="num">${money(row.base)}</td><td class="num">${money(row.bonus)}</td>
              <td class="num">${money(row.deduct)}</td><td class="num"><b>${money(row.net)}</b></td>
              <td>${run.paid ? '<span class="bd ok">مصروف</span>' : '<span class="bd wn">مستحق</span>'}</td>
            </tr>`).join('') : `<tr><td colspan="10" class="mu" style="text-align:center">لا توجد كشوف مرتبات مسجلة في الفترة المحددة</td></tr>`}
        </tbody>
        ${flatRows.length ? `<tfoot><tr><td colspan="5">الإجمالي</td><td class="num">${money(totBase)}</td><td class="num">${money(totBonus)}</td><td class="num">${money(totDeduct)}</td><td class="num">${money(totNet)}</td><td></td></tr></tfoot>` : ''}
      </table>
    </div>
  `;
}

/* 6. تقرير المخزون */
function renderInventoryReport() {
  const val = getInventoryValuation();
  const low = listLowStockProducts();
  const moves = db.stockMoves.filter(mv =>
    (!F.from || mv.date >= F.from) && (!F.to || mv.date <= F.to) &&
    (!INV_FILTER_PROD || String(mv.productId) === String(INV_FILTER_PROD))
  ).slice(-200).reverse();

  return `
    <div class="grid" style="margin-bottom:16px">
      <div class="kpi"><small>عدد الأصناف النشطة</small><b>${db.products.filter(p => p.active !== false).length}</b><small>إجمالي الوحدات: ${money(val.totalUnits)}</small></div>
      <div class="kpi"><small>تقييم المخزون بالتكلفة</small><b>${money(val.totalCost)}</b><small>القيمة البيعية المتوقعة: ${money(val.totalSell)}</small></div>
      <div class="kpi"><small>تنبيهات النواقص</small><b style="color:${low.length ? 'var(--red)' : 'var(--grn)'}">${low.length}</b><small>أصناف عند حد الطلب أو أقل</small></div>
    </div>

    ${low.length ? `<div class="hint" style="margin-bottom:14px"><b>أصناف تحت حد الطلب:</b> ${low.map(p => `${esc(p.name)} (${p.qty} ${esc(p.unit)})`).join(' — ')}</div>` : ''}

    <h3>أرصدة المخزون وتقييم التكلفة</h3>
    <div class="tw" style="margin-bottom:18px">
      <table class="t">
        <thead><tr><th>الكود</th><th>الصنف</th><th>كود اللون</th><th>الوحدة</th><th class="num">الرصيد</th><th class="num">حد الطلب</th><th class="num">متوسط التكلفة</th><th class="num">إجمالي التكلفة</th><th>الحالة</th></tr></thead>
        <tbody>
          ${db.products.length ? db.products.map(p => {
            const lineCost = r2((p.qty || 0) * (p.costPrice || 0));
            const isLow = Number(p.qty) <= Number(p.minQty || 0);
            return `<tr>
              <td>${esc(p.sku)}</td><td>${esc(p.name)}</td><td>${esc(p.colorCode || '—')}</td><td>${esc(p.unit)}</td>
              <td class="num"><b>${money(p.qty)}</b></td><td class="num">${money(p.minQty || 0)}</td>
              <td class="num">${money(p.costPrice || 0)}</td><td class="num">${money(lineCost)}</td>
              <td>${isLow ? '<span class="bd no">نقص / إعادة طلب</span>' : '<span class="bd ok">متوفر</span>'}</td>
            </tr>`;
          }).join('') : `<tr><td colspan="9" class="mu" style="text-align:center">لا توجد أصناف مسجلة في المخزون</td></tr>`}
        </tbody>
        ${db.products.length ? `<tfoot><tr><td colspan="4">الإجمالي</td><td class="num">${money(val.totalUnits)}</td><td></td><td></td><td class="num">${money(val.totalCost)}</td><td></td></tr></tfoot>` : ''}
      </table>
    </div>

    <h3>سجل حركة الصنف</h3>
    <div class="tw">
      <table class="t">
        <thead><tr><th>التاريخ</th><th>المرجع</th><th>الصنف</th><th>النوع</th><th class="num">وارد</th><th class="num">منصرف</th><th class="num">الرصيد بعد الحركة</th><th>ملاحظات</th></tr></thead>
        <tbody>
          ${moves.length ? moves.map(mv => {
            const prod = db.products.find(p => p.id === mv.productId);
            const tMap = { sale: 'بيع', purchase: 'شراء', sale_return: 'مرتجع بيع', purchase_return: 'مرتجع شراء', damaged: 'تالف/عجز', count_adjust: 'تسوية جرد', opening: 'رصيد افتتاحي' };
            return `<tr>
              <td>${fd(mv.date)}</td><td>${esc(mv.ref)}</td><td>${esc(prod ? prod.name : '#' + mv.productId)}</td>
              <td>${esc(tMap[mv.type] || mv.type)}</td>
              <td class="num">${mv.qtyIn ? money(mv.qtyIn) : ''}</td><td class="num">${mv.qtyOut ? money(mv.qtyOut) : ''}</td>
              <td class="num"><b>${money(mv.balQty)}</b></td><td>${esc(mv.note)}</td>
            </tr>`;
          }).join('') : `<tr><td colspan="8" class="mu" style="text-align:center">لا توجد حركات مخزون في الفترة</td></tr>`}
        </tbody>
      </table>
    </div>
  `;
}

/* 7. أعمار الديون وحركة السيولة */
function renderAgingAndLiquidityReport(all) {
  const arAging = computeAging('1100', F.to || today());
  const apAging = computeAging('2000', F.to || today());
  const cashMoves = db.entries.filter(e =>
    (!F.from || e.date >= F.from) && (!F.to || e.date <= F.to) &&
    e.lines.some(l => CASH.includes(l.acc))
  ).slice(-100).reverse();

  return `
    <h3>حركة السيولة (الخزنة والبنك)</h3>
    <div class="grid" style="margin-bottom:16px">
      <div class="kpi"><small>رصيد الخزنة (1000)</small><b>${fm(dc(all, '1000'))}</b></div>
      <div class="kpi"><small>رصيد البنك (1010)</small><b>${fm(dc(all, '1010'))}</b></div>
      <div class="kpi"><small>إجمالي السيولة المتاحة</small><b>${fm(r2(dc(all, '1000') + dc(all, '1010')))}</b></div>
    </div>

    <h3>أعمار ديون العملاء (ذمم مدينة - 1100)</h3>
    <div class="tw" style="margin-bottom:18px">
      <table class="t">
        <thead><tr><th>العميل</th><th class="num">0-30 يوم</th><th class="num">31-60 يوم</th><th class="num">61-90 يوم</th><th class="num">+90 يوم</th><th class="num">الصافي المستحق</th></tr></thead>
        <tbody>
          ${arAging.length ? arAging.map(r => `<tr>
            <td>${esc(r.name)}</td>
            <td class="num">${money(r.b0_30)}</td><td class="num">${money(r.b31_60)}</td>
            <td class="num">${money(r.b61_90)}</td><td class="num">${money(r.b90_plus)}</td>
            <td class="num"><b>${fm(r.total)}</b></td>
          </tr>`).join('') : `<tr><td colspan="6" class="mu" style="text-align:center">لا توجد مديونيات قائمة على العملاء</td></tr>`}
        </tbody>
      </table>
    </div>

    <h3>أعمار ديون الموردين (ذمم دائنة - 2000)</h3>
    <div class="tw" style="margin-bottom:18px">
      <table class="t">
        <thead><tr><th>المورد</th><th class="num">0-30 يوم</th><th class="num">31-60 يوم</th><th class="num">61-90 يوم</th><th class="num">+90 يوم</th><th class="num">الصافي المستحق</th></tr></thead>
        <tbody>
          ${apAging.length ? apAging.map(r => `<tr>
            <td>${esc(r.name)}</td>
            <td class="num">${money(r.b0_30)}</td><td class="num">${money(r.b31_60)}</td>
            <td class="num">${money(r.b61_90)}</td><td class="num">${money(r.b90_plus)}</td>
            <td class="num"><b>${fm(r.total)}</b></td>
          </tr>`).join('') : `<tr><td colspan="6" class="mu" style="text-align:center">لا توجد مستحقات قائمة للموردين</td></tr>`}
        </tbody>
      </table>
    </div>

    <h3>أحدث حركات الخزينة والبنك</h3>
    <div class="tw">
      <table class="t">
        <thead><tr><th>التاريخ</th><th>المرجع</th><th>البيان</th><th class="num">وارد للخزينة/البنك</th><th class="num">منصرف من الخزينة/البنك</th></tr></thead>
        <tbody>
          ${cashMoves.length ? cashMoves.map(e => {
            const cIn = e.lines.filter(l => CASH.includes(l.acc)).reduce((s, l) => s + l.dr, 0);
            const cOut = e.lines.filter(l => CASH.includes(l.acc)).reduce((s, l) => s + l.cr, 0);
            return `<tr><td>${fd(e.date)}</td><td>${esc(e.ref)}</td><td>${esc(e.desc)}</td><td class="num">${cIn ? money(cIn) : ''}</td><td class="num">${cOut ? money(cOut) : ''}</td></tr>`;
          }).join('') : `<tr><td colspan="5" class="mu" style="text-align:center">لا توجد حركات نقدية</td></tr>`}
        </tbody>
      </table>
    </div>
  `;
}

export function renderBS(all, net) {
  const assets = db.accounts.filter(a => a.t === 'asset');
  const liab = db.accounts.filter(a => a.t === 'liability');
  const eq = db.accounts.filter(a => a.t === 'equity');
  const totA = assets.reduce((s, a) => s + bl(all, a.c), 0);
  const totL = liab.reduce((s, a) => s + bl(all, a.c), 0);
  const totE = eq.reduce((s, a) => s + bl(all, a.c), 0) + net;
  return `
    <table class="st">
      <tr class="sec"><td colspan="2">الأصول</td></tr>
      ${assets.map(a => `<tr class="in"><td>${esc(AN(a.c))}</td><td class="num">${fm(bl(all, a.c))}</td></tr>`).join('')}
      <tr class="sub"><td>إجمالي الأصول</td><td class="num">${fm(totA)}</td></tr>
      <tr class="sec"><td colspan="2">الالتزامات وحقوق الملكية</td></tr>
      ${liab.map(a => `<tr class="in"><td>${esc(AN(a.c))}</td><td class="num">${fm(bl(all, a.c))}</td></tr>`).join('')}
      ${eq.map(a => `<tr class="in"><td>${esc(AN(a.c))}</td><td class="num">${fm(bl(all, a.c))}</td></tr>`).join('')}
      <tr class="in"><td>صافي دخل الفترة</td><td class="num">${fm(net)}</td></tr>
      <tr class="grand"><td>إجمالي الالتزامات وحقوق الملكية</td><td class="num">${fm(r2(totL + totE))}</td></tr>
    </table>
  `;
}

export function renderTB(m) {
  let sdr = 0, scr = 0;
  return `
    <div class="tw">
      <table class="t">
        <thead><tr><th>الحساب</th><th>النوع</th><th class="num">مدين</th><th class="num">دائن</th></tr></thead>
        <tbody>
          ${db.accounts.map(a => {
            const o = m[a.c] || { dr: 0, cr: 0 };
            sdr = r2(sdr + o.dr);
            scr = r2(scr + o.cr);
            return `<tr><td>${esc(AN(a.c))}</td><td>${esc(TYPES[a.t] || a.t)}</td><td class="num">${money(o.dr)}</td><td class="num">${money(o.cr)}</td></tr>`;
          }).join('')}
        </tbody>
        <tfoot><tr><td colspan="2">الإجمالي</td><td class="num">${money(sdr)}</td><td class="num">${money(scr)}</td></tr></tfoot>
      </table>
    </div>
  `;
}

export function renderCF() {
  const byCat = { op: 0, inv: 0, fin: 0 };
  for (const e of db.entries) {
    if (F.from && e.date < F.from) continue;
    if (F.to && e.date > F.to) continue;
    let cashDelta = 0;
    for (const l of e.lines) if (CASH.includes(l.acc)) cashDelta = r2(cashDelta + (l.dr - l.cr));
    if (!cashDelta) continue;
    const cat = (CF[e.type] && CF[e.type][0]) || 'op';
    byCat[cat] = r2(byCat[cat] + cashDelta);
  }
  const tot = r2(byCat.op + byCat.inv + byCat.fin);
  return `
    <table class="st">
      <tr class="in"><td>صافي التدفق النقدي من الأنشطة التشغيلية</td><td class="num">${fm(byCat.op)}</td></tr>
      <tr class="in"><td>صافي التدفق النقدي من الأنشطة الاستثمارية</td><td class="num">${fm(byCat.inv)}</td></tr>
      <tr class="in"><td>صافي التدفق النقدي من الأنشطة التمويلية</td><td class="num">${fm(byCat.fin)}</td></tr>
      <tr class="grand"><td>صافي التغير في النقدية</td><td class="num">${fm(tot)}</td></tr>
    </table>
  `;
}

export function exportCurrentReportCSV() {
  const tabs = allowedReportTabs();
  const activeTab = tabs.find(t => t.id === FT) || tabs[0];
  if (!activeTab) return;
  requirePermission(activeTab.p, 'تصدير ' + activeTab.t);

  const m = sumsRange(F.from, F.to);
  const all = sumsPred(e => !F.to || e.date <= F.to);
  let headers = [], rows = [];

  if (FT === 'sales_rep') {
    const d = getSalesReportData();
    headers = ['المرجع', 'التاريخ', 'العميل', 'البيان', 'الإجمالي'];
    rows = d.sales.map(s => {
      const tot = s.sum ? s.sum.total : s.lines.filter(l => ['1000', '1010', '1100'].includes(l.acc)).reduce((a, l) => a + l.dr, 0);
      return [s.ref, s.date, s.party || 'نقدي', s.desc, tot];
    });
  } else if (FT === 'pur_rep') {
    const d = getPurchasesReportData();
    headers = ['المرجع', 'التاريخ', 'المورد', 'البيان', 'الإجمالي'];
    rows = d.purchases.map(p => {
      const tot = p.sum ? p.sum.total : p.lines.filter(l => ['1000', '1010', '2000'].includes(l.acc)).reduce((a, l) => a + l.cr, 0);
      return [p.ref, p.date, p.party || 'نقدي', p.desc, tot];
    });
  } else if (FT === 'exp_rep') {
    headers = ['الحساب', 'المبلغ'];
    rows = db.accounts.filter(a => a.t === 'expense' && a.c !== '5000').map(a => [AN(a.c), dc(m, a.c)]);
  } else if (FT === 'is') {
    const p = computePnL(m);
    headers = ['البند', 'القيمة'];
    rows = [
      ['إجمالي المبيعات', p.grossSales],
      ['مردودات المبيعات', -p.salesReturns],
      ['صافي المبيعات', p.netSales],
      ['تكلفة البضاعة المباعة', -p.cogs],
      ['مجمل الربح', p.grossProfit],
      ['الرواتب والأجور', p.payrollExp],
      ...p.opExps.map(x => [AN(x.acc.c), x.amt]),
      ['صافي الربح الفعلي', p.netProfit]
    ];
  } else if (FT === 'pay_rep') {
    headers = ['المرجع', 'الشهر', 'التاريخ', 'الموظف', 'الأساسي', 'الحوافز', 'الخصومات', 'صافي المستحق'];
    for (const run of db.payrollRuns) {
      if ((F.from && run.date < F.from) || (F.to && run.date > F.to)) continue;
      for (const r of run.rows || []) rows.push([run.ref, run.monthLabel, run.date, r.name, r.base, r.bonus, r.deduct, r.net]);
    }
  } else if (FT === 'inv_rep') {
    headers = ['الكود', 'الصنف', 'كود اللون', 'الوحدة', 'الرصيد', 'حد الطلب', 'متوسط التكلفة', 'إجمالي التكلفة'];
    rows = db.products.map(p => [p.sku, p.name, p.colorCode || '', p.unit, p.qty, p.minQty, p.costPrice, r2(p.qty * p.costPrice)]);
  } else if (FT === 'aging') {
    const ar = computeAging('1100', F.to || today());
    const ap = computeAging('2000', F.to || today());
    headers = ['التصنيف', 'الاسم', '0-30 يوم', '31-60 يوم', '61-90 يوم', '+90 يوم', 'الصافي'];
    rows = [
      ...ar.map(x => ['عميل', x.name, x.b0_30, x.b31_60, x.b61_90, x.b90_plus, x.total]),
      ...ap.map(x => ['مورد', x.name, x.b0_30, x.b31_60, x.b61_90, x.b90_plus, x.total])
    ];
  } else if (FT === 'tb') {
    headers = ['الحساب', 'النوع', 'مدين', 'دائن'];
    rows = db.accounts.map(a => { const o = m[a.c] || { dr: 0, cr: 0 }; return [AN(a.c), TYPES[a.t] || a.t, o.dr, o.cr]; });
  } else if (FT === 'bs') {
    const net = netInc(m);
    headers = ['الحساب', 'التصنيف', 'الرصيد'];
    rows = db.accounts.filter(a => ['asset', 'liability', 'equity'].includes(a.t)).map(a => [AN(a.c), TYPES[a.t], bl(all, a.c)]);
    rows.push(['صافي دخل الفترة', 'حقوق ملكية', net]);
  } else {
    const byCat = { op: 0, inv: 0, fin: 0 };
    for (const e of db.entries) {
      if ((F.from && e.date < F.from) || (F.to && e.date > F.to)) continue;
      let cashDelta = 0;
      for (const l of e.lines) if (CASH.includes(l.acc)) cashDelta = r2(cashDelta + (l.dr - l.cr));
      if (!cashDelta) continue;
      const cat = (CF[e.type] && CF[e.type][0]) || 'op';
      byCat[cat] = r2(byCat[cat] + cashDelta);
    }
    headers = ['النشاط', 'صافي التدفق النقدي'];
    rows = [
      ['الأنشطة التشغيلية', byCat.op],
      ['الأنشطة الاستثمارية', byCat.inv],
      ['الأنشطة التمويلية', byCat.fin],
      ['صافي التغير في النقدية', r2(byCat.op + byCat.inv + byCat.fin)]
    ];
  }

  downloadCSV(`report-${FT}-${today()}.csv`, headers, rows);
  toast('تم تصدير التقرير بصيغة CSV');
}
