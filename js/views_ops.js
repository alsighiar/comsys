import { EV, GROUPS, PAINT_UNITS, PAINT_CATEGORIES } from './constants.js';
import { db, save } from './store.js';
import { hasPermission, requirePermission } from './auth.js';
import {
  AN, partyBal, postEntry, negCheck,
  buildSaleLines, buildPurchaseLines, buildSaleReturnLines, buildPurchaseReturnLines
} from './accounting.js';
import {
  getProduct, upsertProduct, adjustStock, listParties, upsertParty, ensurePartyRecord
} from './inventory.js';
import {
  createQuote, cancelQuote, executeSale, executeSaleReturn,
  createPurchaseOrder, setPurchaseOrderStatus, executePurchase, executePurchaseReturn,
  upsertEmployee, executePayrollRun
} from './commercial.js';
import { $, esc, r2, money, fm, num, today, fd, toast, openModal, closeModal } from './utils.js';

let SALES_TAB = 'sale';
let PUR_TAB = 'purchase';
let INV_TAB = 'catalog';
let FIN_TAB = 'other';
let FIN_EVENT = null;
let PREFILL_DOC = null; // { target: 'sale'|'purchase', sourceId, party, vatRate, items }
let INV_Q = '';

let onReqRender = () => {};
let onShowVoucher = () => {};
let onShowPartyStmt = () => {};
let onShowQuote = () => {};
let onShowPO = () => {};

export function registerOpsCallbacks({ render, showVoucher, showPartyStmt, showQuote, showPO }) {
  onReqRender = render;
  onShowVoucher = showVoucher;
  onShowPartyStmt = showPartyStmt;
  onShowQuote = showQuote;
  onShowPO = showPO;
}

export function setSalesTab(t) { SALES_TAB = t; PREFILL_DOC = null; }
export function setPurTab(t) { PUR_TAB = t; PREFILL_DOC = null; }
export function setInvTab(t) { INV_TAB = t; }
export function setFinTab(t) { FIN_TAB = t; if (t !== 'other') FIN_EVENT = null; }
export function setFinEvent(k) { FIN_EVENT = k; }
export function setInvSearch(v) { INV_Q = v; }
export function getActiveDocKind() {
  return { SALES_TAB, PUR_TAB, INV_TAB, FIN_TAB, FIN_EVENT };
}

function productSelectHTML(selectedId = '', showCost = false) {
  const active = db.products.filter(p => p.active !== false);
  return `
    <select class="iprod" required>
      <option value="">— اختر صنف دهان —</option>
      ${active.map(p => {
        const priceInfo = showCost ? `تكلفة: ${money(p.costPrice)}` : `سعر: ${money(p.sellPrice)}`;
        return `<option value="${p.id}" data-unit="${esc(p.unit)}" data-color="${esc(p.colorCode || '')}" data-qty="${r2(p.qty)}" data-cost="${p.costPrice || 0}" data-sell="${p.sellPrice || 0}" ${String(p.id) === String(selectedId) ? 'selected' : ''}>${esc(p.name)}${p.colorCode ? ' [' + esc(p.colorCode) + ']' : ''} — ${esc(p.unit)} (متاح: ${r2(p.qty)} | ${priceInfo})</option>`;
      }).join('')}
    </select>
  `;
}

function partyDatalistHTML(type, id) {
  const list = listParties(type);
  return `<datalist id="${id}">${list.map(p => `<option value="${esc(p.name)}"></option>`).join('')}</datalist>`;
}

/* ========== المبيعات والعملاء ========== */
export function viewSales() {
  const tabs = [
    { id: 'sale', t: 'فاتورة مبيعات', p: 'add_sale' },
    { id: 'quote', t: 'عروض الأسعار', p: 'sales_quote' },
    { id: 'sale_return', t: 'مرتجع مبيعات', p: 'sale_return' },
    { id: 'collect', t: 'سند قبض / تحصيل', p: 'collect' },
    { id: 'customers', t: 'العملاء وكشف الحساب', p: 'customers_view' }
  ].filter(x => hasPermission(x.p));

  if (!tabs.length) requirePermission('add_sale', 'قسم المبيعات');
  if (!tabs.some(x => x.id === SALES_TAB)) SALES_TAB = tabs[0].id;

  let content = '';
  if (SALES_TAB === 'sale') content = renderCommercialDocForm('sale');
  else if (SALES_TAB === 'quote') content = renderQuotesSection();
  else if (SALES_TAB === 'sale_return') content = renderCommercialDocForm('sale_return');
  else if (SALES_TAB === 'collect') content = renderReceiptVoucherForm('collect');
  else if (SALES_TAB === 'customers') content = renderPartiesDirectory('customer');

  return `
    <div class="card no-print" style="padding:14px 18px">
      <div class="tabs">${tabs.map(x => `<button class="${SALES_TAB === x.id ? 'on' : ''}" data-action="sales-tab" data-tab="${x.id}">${esc(x.t)}</button>`).join('')}</div>
    </div>
    ${content}
  `;
}

/* ========== المشتريات والموردون ========== */
export function viewPurchases() {
  const tabs = [
    { id: 'purchase', t: 'فاتورة شراء', p: 'add_purchase' },
    { id: 'po', t: 'أوامر الشراء', p: 'po' },
    { id: 'purchase_return', t: 'مرتجع مشتريات', p: 'purchase_return' },
    { id: 'pay_supplier', t: 'سند صرف / سداد مورد', p: 'pay_supplier' },
    { id: 'suppliers', t: 'الموردون وكشف الحساب', p: 'suppliers_view' }
  ].filter(x => hasPermission(x.p));

  if (!tabs.length) requirePermission('add_purchase', 'قسم المشتريات');
  if (!tabs.some(x => x.id === PUR_TAB)) PUR_TAB = tabs[0].id;

  let content = '';
  if (PUR_TAB === 'purchase') content = renderCommercialDocForm('purchase');
  else if (PUR_TAB === 'po') content = renderPurchaseOrdersSection();
  else if (PUR_TAB === 'purchase_return') content = renderCommercialDocForm('purchase_return');
  else if (PUR_TAB === 'pay_supplier') content = renderReceiptVoucherForm('pay_supplier');
  else if (PUR_TAB === 'suppliers') content = renderPartiesDirectory('supplier');

  return `
    <div class="card no-print" style="padding:14px 18px">
      <div class="tabs">${tabs.map(x => `<button class="${PUR_TAB === x.id ? 'on' : ''}" data-action="pur-tab" data-tab="${x.id}">${esc(x.t)}</button>`).join('')}</div>
    </div>
    ${content}
  `;
}

function renderCommercialDocForm(kind) {
  const isSaleSide = ['sale', 'quote', 'sale_return'].includes(kind);
  const partyType = isSaleSide ? 'customer' : 'supplier';
  const partyLabel = isSaleSide ? 'العميل / المقاول' : 'المورد';
  const showCost = !isSaleSide;
  const titles = {
    sale: 'إصدار فاتورة مبيعات دهانات',
    quote: 'إنشاء عرض سعر للعميل',
    sale_return: 'تسجيل مرتجع مبيعات',
    purchase: 'تسجيل فاتورة شراء دهانات / خامات',
    po: 'إنشاء أمر شراء لمورد',
    purchase_return: 'تسجيل مرتجع مشتريات'
  };

  const pre = PREFILL_DOC && PREFILL_DOC.target === kind ? PREFILL_DOC : null;
  const partyVal = pre ? pre.party : '';
  const vatVal = pre ? pre.vatRate : (db.settings.vat || 0);

  let payField = '';
  if (kind === 'sale') {
    payField = `<div class="f"><label>طريقة التحصيل</label><select id="doc_pay"><option value="1000">نقداً (الخزنة)</option><option value="1010">تحويل / شيك (البنك)</option><option value="1100">آجل (ذمم العميل)</option></select></div>`;
  } else if (kind === 'purchase') {
    payField = `<div class="f"><label>طريقة السداد</label><select id="doc_pay"><option value="1000">نقداً (الخزنة)</option><option value="1010">تحويل / شيك (البنك)</option><option value="2000">آجل (ذمم المورد)</option></select></div>`;
  } else if (kind === 'sale_return') {
    payField = `<div class="f"><label>تسوية المرتجع عبر</label><select id="doc_pay"><option value="1000">رد نقدي من الخزنة</option><option value="1010">تحويل بنكي</option><option value="1100">خصم من رصيد العميل (آجل)</option></select></div>`;
  } else if (kind === 'purchase_return') {
    payField = `<div class="f"><label>تسوية المرتجع عبر</label><select id="doc_pay"><option value="1000">استرداد نقدي للخزنة</option><option value="1010">تحويل بنكي</option><option value="2000">خصم من حساب المورد (آجل)</option></select></div>`;
  } else if (kind === 'quote') {
    payField = `<div class="f"><label>صلاحية العرض حتى</label><input type="date" id="doc_valid" value="${today()}"></div>`;
  } else if (kind === 'po') {
    payField = `<div class="f"><label>تاريخ التوريد المتوقع</label><input type="date" id="doc_valid" value="${today()}"></div>`;
  }

  const noProductsHint = !db.products.length ? `
    <div class="hint">كتالوج أصناف الدهانات فارغ حالياً. ${hasPermission('inventory_manage') ? 'يمكنك إضافة صنف جديد مباشرة من زر "إضافة صنف دهان جديد" أدناه.' : 'اطلب من أمين المخزن إضافة الأصناف أولاً.'}</div>
  ` : '';

  return `
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px">
        <h3><i class="fa-solid fa-file-invoice"></i> ${esc(titles[kind])}</h3>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${pre ? `<span class="bd wn">محول من ${kind === 'sale' ? 'عرض السعر' : 'أمر الشراء'} #${esc(pre.sourceRef || '')}</span>` : ''}
          ${hasPermission('inventory_manage') ? `<button type="button" class="btn sec sm" data-action="quick-add-product"><i class="fa-solid fa-plus"></i> صنف دهان جديد</button>` : ''}
        </div>
      </div>
      ${noProductsHint}
      <form id="docform" data-action="submit-doc" data-kind="${kind}">
        ${partyDatalistHTML(partyType, 'doc_party_list')}
        <div class="frm2">
          <div class="f"><label>التاريخ</label><input type="date" id="doc_date" value="${today()}" required></div>
          <div class="f"><label>${partyLabel}</label><input id="doc_party" list="doc_party_list" value="${esc(partyVal)}" placeholder="اختر أو اكتب الاسم" ${['quote', 'po'].includes(kind) ? 'required' : ''}></div>
          ${payField}
          <div class="f"><label>نسبة الضريبة (%)</label><input type="number" step="0.01" id="doc_vat" value="${vatVal}"></div>
          <div class="f" style="grid-column:1/-1"><label>البيان / الملاحظات</label><input id="doc_desc" placeholder="اختياري — مثال: توريد دهانات بلاستيك للمشروع" value="${pre ? esc('تحويل مستند رقم ' + (pre.sourceRef || '')) : ''}"></div>
        </div>

        <div class="tw">
          <table class="t" id="doctbl" data-show-cost="${showCost ? '1' : '0'}">
            <thead>
              <tr>
                <th style="min-width:250px">الصنف (كود اللون / الوحدة / الرصيد)</th>
                <th>الوحدة</th>
                <th class="num" style="width:110px">الكمية</th>
                <th class="num" style="width:130px">${showCost ? 'سعر الشراء' : 'سعر البيع'}</th>
                <th class="num">الإجمالي</th>
                <th>حذف</th>
              </tr>
            </thead>
            <tbody></tbody>
          </table>
        </div>

        <div style="margin:10px 0;display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn sec sm" data-action="add-doc-row"><i class="fa-solid fa-plus"></i> إضافة بند</button>
        </div>

        <div class="totbox">
          <div>الصافي قبل الضريبة: <b id="doc_sub">0.00</b></div>
          <div>ضريبة القيمة المضافة: <b id="doc_vamt">0.00</b></div>
          <div>الإجمالي النهائي: <b id="doc_tot">0.00</b> ${esc(db.settings.cur)}</div>
        </div>

        <div id="doc_alerts"></div>
        ${hasPermission('journal') && !['quote', 'po'].includes(kind) ? `<div class="prev" id="doc_prev">معاينة القيد المحاسبي التلقائي ستظهر هنا...</div>` : ''}
        <button class="btn pri"><i class="fa-solid fa-check"></i> ${['quote', 'po'].includes(kind) ? 'حفظ المستند' : 'اعتماد وترحيل المستند'}</button>
      </form>
    </div>
  `;
}

export function addDocRow(preset = null) {
  const tbl = $('#doctbl');
  if (!tbl) return;
  const tb = tbl.querySelector('tbody');
  const showCost = tbl.dataset.showCost === '1';
  const tr = document.createElement('tr');
  tr.innerHTML = `
    <td>${productSelectHTML(preset ? preset.productId : '', showCost)}</td>
    <td class="iunit mu">${preset ? esc(preset.unit || '—') : '—'}</td>
    <td><input class="iqty num" type="text" value="${preset ? preset.qty : 1}"></td>
    <td><input class="iprc num" type="text" value="${preset ? preset.price : 0}"></td>
    <td class="num iline">0.00</td>
    <td><button type="button" class="btn dng sm" data-action="remove-doc-row" aria-label="حذف"><i class="fa-solid fa-trash"></i></button></td>
  `;
  tb.appendChild(tr);
  calcDocRows();
}

export function bindDocForm() {
  const form = $('#docform');
  if (!form) return;
  const kind = form.dataset.kind;
  const pre = PREFILL_DOC && PREFILL_DOC.target === kind ? PREFILL_DOC : null;
  if (pre && Array.isArray(pre.items) && pre.items.length) {
    pre.items.forEach(it => addDocRow(it));
  } else {
    addDocRow();
  }

  form.addEventListener('change', e => {
    if (e.target.classList.contains('iprod')) {
      const tr = e.target.closest('tr');
      const opt = e.target.selectedOptions[0];
      const showCost = $('#doctbl')?.dataset.showCost === '1';
      if (opt && opt.value) {
        tr.querySelector('.iunit').textContent = opt.dataset.unit || '—';
        tr.querySelector('.iprc').value = showCost ? (opt.dataset.cost || 0) : (opt.dataset.sell || 0);
      } else {
        tr.querySelector('.iunit').textContent = '—';
      }
    }
    calcDocRows();
  });
  form.addEventListener('input', () => calcDocRows());
  calcDocRows();
}

export function calcDocRows() {
  const form = $('#docform');
  const tbl = $('#doctbl');
  if (!form || !tbl) return { items: [], sub: 0, vat: 0, total: 0 };
  const kind = form.dataset.kind;
  const items = [];
  const alerts = [];
  let sub = 0;

  tbl.querySelectorAll('tbody tr').forEach(tr => {
    const sel = tr.querySelector('.iprod');
    const pid = Number(sel.value || 0);
    const qty = r2(num(tr.querySelector('.iqty').value));
    const price = r2(num(tr.querySelector('.iprc').value));
    const lineTot = r2(qty * price);
    tr.querySelector('.iline').textContent = money(lineTot);
    sub = r2(sub + lineTot);

    if (pid) {
      const prod = getProduct(pid);
      if (prod) {
        items.push({ productId: pid, qty, price, total: lineTot, cost: prod.costPrice || 0 });
        if ((kind === 'sale' || kind === 'purchase_return') && qty > r2(prod.qty)) {
          alerts.push(`تنبيه مخزون: الكمية المطلوبة من "${prod.name}" (${qty} ${prod.unit}) تتجاوز الرصيد المتاح (${r2(prod.qty)} ${prod.unit}) وسيتم منع الترحيل بالسالب.`);
        }
      }
    }
  });

  const vr = Math.max(0, r2(num($('#doc_vat')?.value || 0)));
  const vat = r2(sub * (vr / 100));
  const total = r2(sub + vat);
  if ($('#doc_sub')) $('#doc_sub').textContent = money(sub);
  if ($('#doc_vamt')) $('#doc_vamt').textContent = money(vat);
  if ($('#doc_tot')) $('#doc_tot').textContent = money(total);

  let previewLines = [];
  const party = ($('#doc_party')?.value || '').trim();
  const payAcc = $('#doc_pay')?.value || '1000';
  const estCogs = r2(items.reduce((s, it) => s + it.qty * (it.cost || 0), 0));

  if (kind === 'sale') previewLines = buildSaleLines({ payAcc, party, sub, vat, total, cogs: estCogs });
  else if (kind === 'purchase') previewLines = buildPurchaseLines({ payAcc, party, sub, vat, total });
  else if (kind === 'sale_return') previewLines = buildSaleReturnLines({ settleAcc: payAcc, party, sub, vat, total, cogs: estCogs });
  else if (kind === 'purchase_return') previewLines = buildPurchaseReturnLines({ settleAcc: payAcc, party, sub, vat, total });

  if (previewLines.length) {
    negCheck(previewLines).forEach(w => alerts.push(w));
  }

  const alertBox = $('#doc_alerts');
  if (alertBox) alertBox.innerHTML = alerts.map(a => `<div class="hint">${esc(a)}</div>`).join('');

  const prevBox = $('#doc_prev');
  if (prevBox) {
    prevBox.innerHTML = previewLines.length
      ? '<b>معاينة القيد المحاسبي التلقائي:</b><br>' + previewLines.map(l => `${esc(AN(l.acc))}${l.party ? ' (' + esc(l.party) + ')' : ''} — ${l.dr ? 'مدين: <b>' + money(l.dr) + '</b>' : 'دائن: <b>' + money(l.cr) + '</b>'}`).join('<br>')
      : 'معاينة القيد المحاسبي التلقائي ستظهر هنا...';
  }

  return { items, sub, vat, total };
}

export function submitDocForm(ev) {
  ev.preventDefault();
  const form = ev.target;
  const kind = form.dataset.kind;
  try {
    const date = $('#doc_date').value || today();
    const party = ($('#doc_party')?.value || '').trim();
    const desc = ($('#doc_desc')?.value || '').trim();
    const vatRate = num($('#doc_vat')?.value || 0);
    const payAcc = $('#doc_pay')?.value || '1000';
    const validDate = $('#doc_valid')?.value || today();
    const rows = [];
    $('#doctbl tbody tr').forEach(tr => {
      const productId = Number(tr.querySelector('.iprod').value || 0);
      const qty = num(tr.querySelector('.iqty').value);
      const price = num(tr.querySelector('.iprc').value);
      if (productId || qty > 0) rows.push({ productId, qty, price });
    });

    const pre = PREFILL_DOC && PREFILL_DOC.target === kind ? PREFILL_DOC : null;
    if (kind === 'quote') {
      const q = createQuote({ date, validUntil: validDate, customerName: party, vatRate, items: rows, notes: desc });
      toast('تم حفظ عرض السعر رقم ' + q.ref);
    } else if (kind === 'po') {
      const po = createPurchaseOrder({ date, expectedDate: validDate, supplierName: party, vatRate, items: rows, notes: desc });
      toast('تم حفظ أمر الشراء رقم ' + po.ref);
    } else if (kind === 'sale') {
      const e = executeSale({ date, desc, party, payAcc, vatRate, items: rows, quoteId: pre ? pre.sourceId : null });
      PREFILL_DOC = null;
      toast('تم ترحيل فاتورة المبيعات رقم ' + e.ref);
    } else if (kind === 'purchase') {
      const e = executePurchase({ date, desc, party, payAcc, vatRate, items: rows, poId: pre ? pre.sourceId : null });
      PREFILL_DOC = null;
      toast('تم ترحيل فاتورة الشراء رقم ' + e.ref);
    } else if (kind === 'sale_return') {
      const e = executeSaleReturn({ date, desc, party, settleAcc: payAcc, vatRate, items: rows });
      toast('تم ترحيل مرتجع المبيعات رقم ' + e.ref);
    } else if (kind === 'purchase_return') {
      const e = executePurchaseReturn({ date, desc, party, settleAcc: payAcc, vatRate, items: rows });
      toast('تم ترحيل مرتجع المشتريات رقم ' + e.ref);
    }
    onReqRender();
  } catch (err) {
    toast(err.message || 'حدث خطأ أثناء حفظ المستند', 'err');
  }
}

function renderQuotesSection() {
  const statusMap = { open: ['مفتوح', 'wn'], converted: ['تم التحويل لفاتورة', 'ok'], cancelled: ['ملغى', 'no'] };
  return `
    ${renderCommercialDocForm('quote')}
    <div class="card">
      <h3><i class="fa-solid fa-file-signature"></i> سجل عروض الأسعار</h3>
      <div class="tw">
        <table class="t">
          <thead><tr><th>المرجع</th><th>التاريخ</th><th>العميل</th><th class="num">الإجمالي</th><th>الحالة</th><th>إجراءات</th></tr></thead>
          <tbody>
            ${db.quotes.length ? db.quotes.map(q => {
              const st = statusMap[q.status] || ['مفتوح', 'wn'];
              return `<tr>
                <td><b>${esc(q.ref)}</b></td><td>${fd(q.date)}</td><td>${esc(q.customerName)}</td>
                <td class="num">${money(q.total)}</td>
                <td><span class="bd ${st[1]}">${st[0]}</span></td>
                <td style="display:flex;gap:6px;flex-wrap:wrap">
                  <button class="btn sec sm" data-action="view-quote" data-id="${q.id}">عرض / طباعة</button>
                  ${q.status === 'open' && hasPermission('add_sale') ? `<button class="btn pri sm" data-action="convert-quote" data-id="${q.id}">تحويل لفاتورة بيع</button>` : ''}
                  ${q.status === 'open' ? `<button class="btn dng sm" data-action="cancel-quote" data-id="${q.id}">إلغاء</button>` : ''}
                </td>
              </tr>`;
            }).join('') : `<tr><td colspan="6" class="mu" style="text-align:center">لا توجد عروض أسعار مسجلة بعد</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderPurchaseOrdersSection() {
  const statusMap = { pending: ['قيد المراجعة', 'wn'], approved: ['معتمد', 'ok'], converted: ['تم التوريد (فاتورة)', 'ok'], cancelled: ['ملغى', 'no'] };
  return `
    ${renderCommercialDocForm('po')}
    <div class="card">
      <h3><i class="fa-solid fa-clipboard-list"></i> سجل أوامر الشراء</h3>
      <div class="tw">
        <table class="t">
          <thead><tr><th>المرجع</th><th>التاريخ</th><th>المورد</th><th class="num">الإجمالي</th><th>الحالة</th><th>إجراءات</th></tr></thead>
          <tbody>
            ${db.purchaseOrders.length ? db.purchaseOrders.map(po => {
              const st = statusMap[po.status] || ['قيد المراجعة', 'wn'];
              return `<tr>
                <td><b>${esc(po.ref)}</b></td><td>${fd(po.date)}</td><td>${esc(po.supplierName)}</td>
                <td class="num">${money(po.total)}</td>
                <td><span class="bd ${st[1]}">${st[0]}</span></td>
                <td style="display:flex;gap:6px;flex-wrap:wrap">
                  <button class="btn sec sm" data-action="view-po" data-id="${po.id}">عرض / طباعة</button>
                  ${po.status === 'pending' ? `<button class="btn sec sm" data-action="approve-po" data-id="${po.id}">اعتماد</button>` : ''}
                  ${(po.status === 'pending' || po.status === 'approved') && hasPermission('add_purchase') ? `<button class="btn pri sm" data-action="convert-po" data-id="${po.id}">تحويل لفاتورة شراء</button>` : ''}
                  ${(po.status === 'pending' || po.status === 'approved') ? `<button class="btn dng sm" data-action="cancel-po" data-id="${po.id}">إلغاء</button>` : ''}
                </td>
              </tr>`;
            }).join('') : `<tr><td colspan="6" class="mu" style="text-align:center">لا توجد أوامر شراء مسجلة بعد</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

export function convertQuoteToSale(quoteId) {
  requirePermission('add_sale', 'تحويل عرض السعر إلى فاتورة مبيعات');
  const q = db.quotes.find(x => x.id === Number(quoteId));
  if (!q || q.status !== 'open') return;
  PREFILL_DOC = {
    target: 'sale',
    sourceId: q.id,
    sourceRef: q.ref,
    party: q.customerName,
    vatRate: q.vatRate,
    items: q.items
  };
  SALES_TAB = 'sale';
  toast('تم تحميل بنود عرض السعر — راجع طريقة التحصيل واضغط اعتماد وترحيل');
  onReqRender();
}

export function convertPOToPurchase(poId) {
  requirePermission('add_purchase', 'تحويل أمر الشراء إلى فاتورة شراء');
  const po = db.purchaseOrders.find(x => x.id === Number(poId));
  if (!po || po.status === 'converted' || po.status === 'cancelled') return;
  PREFILL_DOC = {
    target: 'purchase',
    sourceId: po.id,
    sourceRef: po.ref,
    party: po.supplierName,
    vatRate: po.vatRate,
    items: po.items
  };
  PUR_TAB = 'purchase';
  toast('تم تحميل بنود أمر الشراء — راجع طريقة السداد واضغط اعتماد وترحيل');
  onReqRender();
}

/* ========== سندات القبض والصرف ========== */
function renderReceiptVoucherForm(kind) {
  const isCollect = kind === 'collect';
  const partyType = isCollect ? 'customer' : 'supplier';
  const list = listParties(partyType);
  const acc = isCollect ? '1100' : '2000';
  const recent = db.entries.filter(e => e.type === kind).slice(-12).reverse();

  return `
    <div class="card">
      <h3><i class="${EV[kind].i}"></i> ${esc(EV[kind].t)}</h3>
      <p class="mu">${esc(EV[kind].d)}</p>
      <form id="simpleform" data-action="submit-simple-entry" data-kind="${kind}">
        ${partyDatalistHTML(partyType, 'voucher_party_list')}
        <div class="frm2">
          <div class="f"><label>التاريخ</label><input type="date" id="sf_date" value="${today()}" required></div>
          <div class="f"><label>${isCollect ? 'العميل' : 'المورد'}</label><input id="sf_party" list="voucher_party_list" required placeholder="اختر أو اكتب الاسم"></div>
          <div class="f"><label>الحساب النقدي</label><select id="sf_cash"><option value="1000">الخزنة (نقداً)</option><option value="1010">البنك (تحويل / شيك)</option></select></div>
          <div class="f"><label>المبلغ (${esc(db.settings.cur)})</label><input type="text" id="sf_amt" required placeholder="0.00"></div>
          <div class="f" style="grid-column:1/-1"><label>البيان</label><input id="sf_desc" required placeholder="${isCollect ? 'تحصيل دفعة من حساب العميل' : 'سداد دفعة من مستحقات المورد'}"></div>
        </div>
        <div id="sf_party_bal" class="mu" style="margin-bottom:10px"></div>
        <div id="sf_alerts"></div>
        ${hasPermission('journal') ? `<div class="prev" id="sf_prev">معاينة القيد المحاسبي ستظهر هنا...</div>` : ''}
        <button class="btn pri">حفظ وترحيل السند</button>
      </form>
    </div>

    <div class="card">
      <h3>أحدث السندات المسجلة</h3>
      <div class="tw">
        <table class="t">
          <thead><tr><th>المرجع</th><th>التاريخ</th><th>الطرف</th><th>البيان</th><th class="num">المبلغ</th><th>عرض</th></tr></thead>
          <tbody>
            ${recent.length ? recent.map(e => {
              const tot = e.lines.reduce((s, l) => s + l.dr, 0);
              return `<tr><td>${esc(e.ref)}</td><td>${fd(e.date)}</td><td>${esc(e.party)}</td><td>${esc(e.desc)}</td><td class="num">${money(tot)}</td><td><button class="btn sec sm" data-action="view-voucher" data-entry-id="${e.id}">سند</button></td></tr>`;
            }).join('') : `<tr><td colspan="6" class="mu" style="text-align:center">لا توجد سندات مسجلة بعد</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

/* ========== دليل العملاء والموردين وكشوف الحسابات ========== */
function renderPartiesDirectory(type) {
  const isSup = type === 'supplier';
  const canManage = hasPermission(isSup ? 'suppliers_manage' : 'customers_manage');
  const list = listParties(type);
  const acc = isSup ? '2000' : '1100';

  return `
    ${canManage ? `
    <div class="card">
      <h3><i class="fa-solid fa-user-plus"></i> إضافة ${isSup ? 'مورد' : 'عميل'} جديد</h3>
      <form data-action="save-party" data-party-type="${type}" class="frm2">
        <div class="f"><label>الاسم</label><input id="pt_name" required placeholder="${isSup ? 'اسم شركة المورد / المصنع' : 'اسم العميل / المقاول / المعرض'}"></div>
        <div class="f"><label>رقم الهاتف</label><input id="pt_phone" placeholder="اختياري"></div>
        <div class="f"><label>العنوان</label><input id="pt_addr" placeholder="اختياري"></div>
        <div class="f" style="align-self:end"><button class="btn pri">حفظ ${isSup ? 'المورد' : 'العميل'}</button></div>
      </form>
    </div>` : ''}

    <div class="card">
      <h3><i class="fa-solid fa-address-book"></i> قائمة ${isSup ? 'الموردين' : 'العملاء'} والأرصدة الحالية</h3>
      <div class="tw">
        <table class="t">
          <thead><tr><th>الاسم</th><th>الهاتف</th><th>العنوان</th><th class="num">الرصيد الحالي</th><th>كشف حساب</th></tr></thead>
          <tbody>
            ${list.length ? list.map(p => {
              const bal = isSup ? -partyBal(acc, p.name) : partyBal(acc, p.name);
              return `<tr>
                <td><b>${esc(p.name)}</b></td><td>${esc(p.phone || '—')}</td><td>${esc(p.address || '—')}</td>
                <td class="num"><b>${fm(bal)}</b></td>
                <td><button class="btn sec sm" data-action="party-stmt" data-acc="${acc}" data-party="${esc(p.name)}"><i class="fa-solid fa-file-lines"></i> كشف حساب</button></td>
              </tr>`;
            }).join('') : `<tr><td colspan="5" class="mu" style="text-align:center">لا توجد بيانات مسجلة بعد</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

export function savePartyForm(ev) {
  ev.preventDefault();
  const type = ev.target.dataset.partyType;
  try {
    upsertParty({
      type,
      name: $('#pt_name').value,
      phone: $('#pt_phone').value,
      address: $('#pt_addr').value
    });
    toast('تم حفظ البيانات بنجاح');
    onReqRender();
  } catch (err) {
    toast(err.message, 'err');
  }
}

/* ========== المخازن والدهانات ========== */
export function viewInventory() {
  const tabs = [
    { id: 'catalog', t: 'كتالوج الدهانات والأرصدة', p: 'inventory_view' },
    { id: 'adjust', t: 'تسوية التالف والعجز والجرد', p: 'inventory_manage' },
    { id: 'moves', t: 'حركة الأصناف', p: 'inventory_view' }
  ].filter(x => hasPermission(x.p));

  if (!tabs.length) requirePermission('inventory_view', 'إدارة المخزون');
  if (!tabs.some(x => x.id === INV_TAB)) INV_TAB = tabs[0].id;

  let content = '';
  if (INV_TAB === 'catalog') content = renderCatalogTab();
  else if (INV_TAB === 'adjust') content = renderStockAdjustTab();
  else content = renderStockMovesTab();

  return `
    <div class="card no-print" style="padding:14px 18px">
      <div class="tabs">${tabs.map(x => `<button class="${INV_TAB === x.id ? 'on' : ''}" data-action="inv-tab" data-tab="${x.id}">${esc(x.t)}</button>`).join('')}</div>
    </div>
    ${content}
  `;
}

function renderCatalogTab() {
  const canManage = hasPermission('inventory_manage');
  const q = INV_Q.trim().toLowerCase();
  const items = db.products.filter(p => !q || (p.name + ' ' + p.sku + ' ' + (p.colorCode || '') + ' ' + p.category).toLowerCase().includes(q));

  return `
    ${canManage ? `
    <div class="card">
      <h3><i class="fa-solid fa-fill-drip"></i> إضافة صنف دهان / خامة للكتالوج</h3>
      <form data-action="save-product" class="frm2">
        <div class="f"><label>اسم الصنف</label><input id="pr_name" required placeholder="مثال: دهان بلاستيك مطفي فائق الجودة"></div>
        <div class="f"><label>كود الصنف (SKU)</label><input id="pr_sku" placeholder="يُنشأ تلقائياً إذا تُرك فارغاً"></div>
        <div class="f"><label>كود اللون / الدرجة</label><input id="pr_color" placeholder="مثال: RAL-9010 / أبيض ناصع"></div>
        <div class="f"><label>التصنيف</label><select id="pr_cat">${PAINT_CATEGORIES.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}</select></div>
        <div class="f"><label>وحدة القياس</label><select id="pr_unit">${PAINT_UNITS.map(u => `<option value="${esc(u)}">${esc(u)}</option>`).join('')}</select></div>
        <div class="f"><label>حد إعادة الطلب (التنبيه)</label><input type="number" step="0.01" id="pr_min" value="5"></div>
        <div class="f"><label>الكمية الافتتاحية (اختياري)</label><input type="number" step="0.01" id="pr_qty" value="0"></div>
        <div class="f"><label>سعر التكلفة المبدئي</label><input type="number" step="0.01" id="pr_cost" value="0"></div>
        <div class="f"><label>سعر البيع الافتراضي</label><input type="number" step="0.01" id="pr_sell" value="0"></div>
        <div class="f" style="align-self:end"><button class="btn pri">حفظ الصنف بالمخزن</button></div>
      </form>
    </div>` : ''}

    <div class="card">
      <div class="bar">
        <h3 style="margin:0"><i class="fa-solid fa-boxes-stacked"></i> أرصدة أصناف الدهانات (${items.length})</h3>
        <span class="sp"></span>
        <div class="f" style="min-width:240px"><input value="${esc(INV_Q)}" data-action="search-inv" placeholder="بحث بالاسم، الكود، أو كود اللون..."></div>
      </div>
      <div class="tw">
        <table class="t">
          <thead><tr><th>الكود</th><th>الصنف</th><th>كود اللون</th><th>التصنيف</th><th>الوحدة</th><th class="num">الرصيد</th><th class="num">التكلفة</th><th class="num">سعر البيع</th><th>الحالة</th>${canManage ? '<th>تعديل</th>' : ''}</tr></thead>
          <tbody>
            ${items.length ? items.map(p => {
              const isLow = Number(p.qty) <= Number(p.minQty || 0);
              return `<tr>
                <td>${esc(p.sku)}</td><td><b>${esc(p.name)}</b></td><td>${esc(p.colorCode || '—')}</td>
                <td>${esc(p.category)}</td><td>${esc(p.unit)}</td>
                <td class="num"><b>${money(p.qty)}</b></td>
                <td class="num">${money(p.costPrice || 0)}</td>
                <td class="num">${money(p.sellPrice || 0)}</td>
                <td>${isLow ? '<span class="bd no">نقص مخزون</span>' : '<span class="bd ok">متوفر</span>'}</td>
                ${canManage ? `<td><button class="btn sec sm" data-action="edit-product" data-id="${p.id}">تعديل</button></td>` : ''}
              </tr>`;
            }).join('') : `<tr><td colspan="${canManage ? 10 : 9}" class="mu" style="text-align:center">لا توجد أصناف مطابقة</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderStockAdjustTab() {
  return `
    <div class="card">
      <h3><i class="fa-solid fa-triangle-exclamation"></i> تسوية التالف والعجز والجرد المخزني</h3>
      <p class="mu">تسجل هذه الشاشة عبوات الدهانات التالفة أو فروق الجرد الفعلي وتحدّث الرصيد والمحاسبة تلقائياً.</p>
      <form data-action="submit-stock-adjust" class="frm2">
        <div class="f"><label>التاريخ</label><input type="date" id="adj_date" value="${today()}" required></div>
        <div class="f"><label>نوع التسوية</label>
          <select id="adj_mode">
            <option value="damaged">إثبات تالف / عجز / منتهي الصلاحية (خصم كمية)</option>
            <option value="count">جرد فعلي (تحديد الكمية الفعلية الموجودة بالمخزن)</option>
          </select>
        </div>
        <div class="f" style="grid-column:1/-1"><label>الصنف</label>
          <select id="adj_prod" required>
            <option value="">— اختر الصنف —</option>
            ${db.products.map(p => `<option value="${p.id}">${esc(p.name)} (${esc(p.unit)}) — الرصيد الحالي: ${money(p.qty)}</option>`).join('')}
          </select>
        </div>
        <div class="f"><label>الكمية (التالفة أو الفعلية حسب النوع)</label><input type="number" step="0.01" id="adj_qty" required></div>
        <div class="f"><label>السبب / الملاحظات</label><input id="adj_reason" required placeholder="مثال: جرد شهري / تلف عبوات أثناء النقل"></div>
        <div class="f" style="grid-column:1/-1"><button class="btn pri">اعتماد التسوية المخزنية</button></div>
      </form>
    </div>
  `;
}

function renderStockMovesTab() {
  const moves = db.stockMoves.slice(-150).reverse();
  const tMap = { sale: 'بيع', purchase: 'شراء', sale_return: 'مرتجع بيع', purchase_return: 'مرتجع شراء', damaged: 'تالف/عجز', count_adjust: 'تسوية جرد', opening: 'رصيد افتتاحي' };
  return `
    <div class="card">
      <h3><i class="fa-solid fa-arrows-rotate"></i> سجل حركة المخزون</h3>
      <div class="tw">
        <table class="t">
          <thead><tr><th>التاريخ</th><th>المرجع</th><th>الصنف</th><th>النوع</th><th class="num">وارد</th><th class="num">منصرف</th><th class="num">الرصيد</th><th>ملاحظات</th></tr></thead>
          <tbody>
            ${moves.length ? moves.map(mv => {
              const p = getProduct(mv.productId);
              return `<tr>
                <td>${fd(mv.date)}</td><td>${esc(mv.ref)}</td><td>${esc(p ? p.name : '#' + mv.productId)}</td>
                <td>${esc(tMap[mv.type] || mv.type)}</td>
                <td class="num">${mv.qtyIn ? money(mv.qtyIn) : ''}</td>
                <td class="num">${mv.qtyOut ? money(mv.qtyOut) : ''}</td>
                <td class="num"><b>${money(mv.balQty)}</b></td>
                <td>${esc(mv.note)}</td>
              </tr>`;
            }).join('') : `<tr><td colspan="8" class="mu" style="text-align:center">لا توجد حركات مخزون مسجلة بعد</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

export function openQuickAddProductModal() {
  requirePermission('inventory_manage', 'إضافة صنف دهان');
  openModal(`
    <h3><i class="fa-solid fa-fill-drip"></i> إضافة صنف دهان جديد</h3>
    <form data-action="save-product-modal" class="frm2">
      <div class="f"><label>اسم الصنف</label><input id="qm_name" required placeholder="مثال: جالون لاكيه لامع"></div>
      <div class="f"><label>كود اللون</label><input id="qm_color" placeholder="RAL / كود اللون"></div>
      <div class="f"><label>وحدة القياس</label><select id="qm_unit">${PAINT_UNITS.map(u => `<option value="${esc(u)}">${esc(u)}</option>`).join('')}</select></div>
      <div class="f"><label>التصنيف</label><select id="qm_cat">${PAINT_CATEGORIES.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}</select></div>
      <div class="f"><label>سعر البيع الافتراضي</label><input type="number" step="0.01" id="qm_sell" value="0"></div>
      <div class="f"><label>حد الطلب</label><input type="number" step="0.01" id="qm_min" value="5"></div>
      <div style="grid-column:1/-1;display:flex;gap:8px;justify-content:flex-end;margin-top:8px">
        <button type="button" class="btn sec" data-action="close-modal">إلغاء</button>
        <button class="btn pri">إضافة الصنف</button>
      </div>
    </form>
  `);
}

export function openEditProductModal(id) {
  requirePermission('inventory_manage', 'تعديل صنف دهان');
  const p = getProduct(id);
  if (!p) return;
  openModal(`
    <h3><i class="fa-solid fa-pen"></i> تعديل صنف: ${esc(p.name)}</h3>
    <form data-action="update-product-modal" data-id="${p.id}" class="frm2">
      <div class="f"><label>اسم الصنف</label><input id="ep_name" value="${esc(p.name)}" required></div>
      <div class="f"><label>كود الصنف (SKU)</label><input id="ep_sku" value="${esc(p.sku)}" required></div>
      <div class="f"><label>كود اللون</label><input id="ep_color" value="${esc(p.colorCode || '')}"></div>
      <div class="f"><label>وحدة القياس</label><select id="ep_unit">${PAINT_UNITS.map(u => `<option value="${esc(u)}" ${p.unit === u ? 'selected' : ''}>${esc(u)}</option>`).join('')}</select></div>
      <div class="f"><label>التصنيف</label><select id="ep_cat">${PAINT_CATEGORIES.map(c => `<option value="${esc(c)}" ${p.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
      <div class="f"><label>سعر البيع</label><input type="number" step="0.01" id="ep_sell" value="${p.sellPrice || 0}"></div>
      <div class="f"><label>حد الطلب</label><input type="number" step="0.01" id="ep_min" value="${p.minQty || 0}"></div>
      <div style="grid-column:1/-1;display:flex;gap:8px;justify-content:flex-end;margin-top:8px">
        <button type="button" class="btn sec" data-action="close-modal">إلغاء</button>
        <button class="btn pri">حفظ التعديلات</button>
      </div>
    </form>
  `);
}

export function saveProductForm(ev) {
  ev.preventDefault();
  try {
    upsertProduct({
      name: $('#pr_name').value,
      sku: $('#pr_sku').value,
      colorCode: $('#pr_color').value,
      category: $('#pr_cat').value,
      unit: $('#pr_unit').value,
      minQty: $('#pr_min').value,
      qty: $('#pr_qty').value,
      costPrice: $('#pr_cost').value,
      sellPrice: $('#pr_sell').value
    });
    toast('تم إضافة الصنف إلى كتالوج المخزون');
    onReqRender();
  } catch (err) {
    toast(err.message, 'err');
  }
}

export function saveProductModal(ev) {
  ev.preventDefault();
  try {
    const newProd = upsertProduct({
      name: $('#qm_name').value,
      colorCode: $('#qm_color').value,
      unit: $('#qm_unit').value,
      category: $('#qm_cat').value,
      sellPrice: $('#qm_sell').value,
      minQty: $('#qm_min').value,
      qty: 0,
      costPrice: 0
    });
    closeModal();
    toast('تمت إضافة الصنف بنجاح');
    const tbl = $('#doctbl');
    if (tbl) {
      const showCost = tbl.dataset.showCost === '1';
      let assigned = false;
      tbl.querySelectorAll('tbody tr').forEach(tr => {
        const sel = tr.querySelector('.iprod');
        if (!sel) return;
        const prevVal = sel.value;
        const targetId = (!prevVal && !assigned) ? String(newProd.id) : prevVal;
        if (!prevVal && !assigned) assigned = true;
        const tmp = document.createElement('div');
        tmp.innerHTML = productSelectHTML(targetId, showCost);
        const freshSel = tmp.querySelector('select');
        sel.innerHTML = freshSel.innerHTML;
        sel.value = targetId;
        if (targetId === String(newProd.id)) {
          tr.querySelector('.iunit').textContent = newProd.unit || '—';
          tr.querySelector('.iprc').value = showCost ? (newProd.costPrice || 0) : (newProd.sellPrice || 0);
        }
      });
      calcDocRows();
    } else {
      onReqRender();
    }
  } catch (err) {
    toast(err.message, 'err');
  }
}

export function updateProductModal(ev) {
  ev.preventDefault();
  try {
    upsertProduct({
      id: ev.target.dataset.id,
      name: $('#ep_name').value,
      sku: $('#ep_sku').value,
      colorCode: $('#ep_color').value,
      unit: $('#ep_unit').value,
      category: $('#ep_cat').value,
      sellPrice: $('#ep_sell').value,
      minQty: $('#ep_min').value
    });
    closeModal();
    toast('تم تحديث الصنف');
    onReqRender();
  } catch (err) {
    toast(err.message, 'err');
  }
}

export function submitStockAdjustForm(ev) {
  ev.preventDefault();
  try {
    const res = adjustStock({
      date: $('#adj_date').value,
      mode: $('#adj_mode').value,
      productId: $('#adj_prod').value,
      qtyValue: $('#adj_qty').value,
      reason: $('#adj_reason').value
    });
    toast('تم اعتماد التسوية المخزنية وتحديث الرصيد إلى ' + money(res.product.qty));
    onReqRender();
  } catch (err) {
    toast(err.message, 'err');
  }
}

/* ========== المصروفات والمرتبات والقيود المالية ========== */
export function viewFinance() {
  const tabs = [
    { id: 'other', t: 'المصروفات والخزينة والتمويل', p: 'add_other' },
    { id: 'payroll', t: 'الموظفون والمرتبات', p: 'payroll' },
    { id: 'manual', t: 'قيد يومية يدوي (للمحاسبين)', p: 'manual' }
  ].filter(x => hasPermission(x.p));

  if (!tabs.length) requirePermission('add_other', 'المصروفات والمالية');
  if (!tabs.some(x => x.id === FIN_TAB)) FIN_TAB = tabs[0].id;

  let content = '';
  if (FIN_TAB === 'other') content = renderOtherFinanceTab();
  else if (FIN_TAB === 'payroll') content = renderPayrollTab();
  else content = renderManualJournalTab();

  return `
    <div class="card no-print" style="padding:14px 18px">
      <div class="tabs">${tabs.map(x => `<button class="${FIN_TAB === x.id ? 'on' : ''}" data-action="fin-tab" data-tab="${x.id}">${esc(x.t)}</button>`).join('')}</div>
    </div>
    ${content}
  `;
}

function renderOtherFinanceTab() {
  if (!FIN_EVENT) {
    const allowed = GROUPS.map(([g, list]) => [g, list.filter(k => k !== 'manual' && EV[k] && hasPermission(EV[k].p))]).filter(([, list]) => list.length);
    return allowed.map(([g, list]) => `
      <div class="card">
        <h3>${esc(g)}</h3>
        <div class="evgrid">
          ${list.map(k => {
            const v = EV[k];
            return `<button class="evb" data-action="start-fin-event" data-event="${k}"><i class="${v.i}"></i><span><b>${esc(v.t)}</b><small>${esc(v.d)}</small></span></button>`;
          }).join('')}
        </div>
      </div>
    `).join('');
  }
  const v = EV[FIN_EVENT];
  return `
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <h3><i class="${v.i}"></i> ${esc(v.t)}</h3>
        <button class="btn sec sm" data-action="clear-fin-event"><i class="fa-solid fa-arrow-right"></i> رجوع للقائمة</button>
      </div>
      <p class="mu">${esc(v.d)}</p>
      <form id="simpleform" data-action="submit-simple-entry" data-kind="${FIN_EVENT}">
        <div class="frm2">
          <div class="f"><label>التاريخ</label><input type="date" id="sf_date" value="${today()}" required></div>
          <div class="f"><label>البيان / الوصف</label><input id="sf_desc" required placeholder="مثال: سداد إيجار المعرض / نقل بضاعة"></div>
          ${FIN_EVENT === 'expense' ? `
            <div class="f"><label>بند المصروف</label><select id="sf_exp">${db.accounts.filter(a => a.t === 'expense' && a.c !== '5000').map(a => `<option value="${a.c}">${esc(a.c + ' - ' + a.n)}</option>`).join('')}</select></div>
            <div class="f"><label>طريقة السداد</label><select id="sf_cash"><option value="1000">الخزنة (نقداً)</option><option value="1010">البنك</option><option value="2200">مصروف مستحق</option></select></div>
          ` : ''}
          ${FIN_EVENT === 'bank_transfer' ? `
            <div class="f"><label>اتجاه التحويل</label><select id="sf_bdir"><option value="dep">إيداع من الخزنة إلى البنك</option><option value="wd">سحب من البنك إلى الخزنة</option></select></div>
          ` : ''}
          ${['capital', 'withdraw', 'loan_in', 'loan_out', 'fixed_asset', 'depreciation'].includes(FIN_EVENT) ? `
            <div class="f"><label>الحساب النقدي / المقابل</label><select id="sf_cash"><option value="1000">الخزنة (1000)</option><option value="1010">البنك (1010)</option></select></div>
          ` : ''}
          <div class="f"><label>المبلغ (${esc(db.settings.cur)})</label><input type="text" id="sf_amt" required placeholder="0.00"></div>
        </div>
        <div id="sf_alerts"></div>
        ${hasPermission('journal') ? `<div class="prev" id="sf_prev">معاينة القيد المحاسبي ستظهر هنا...</div>` : ''}
        <button class="btn pri">اعتماد وترحيل العملية</button>
      </form>
    </div>
  `;
}

function buildSimpleEntryLines(kind) {
  const amt = r2(num($('#sf_amt')?.value || 0));
  const party = ($('#sf_party')?.value || '').trim();
  const cash = $('#sf_cash')?.value || '1000';
  if (!amt || amt <= 0) return [];
  if (kind === 'expense') {
    return [
      { acc: $('#sf_exp').value, dr: amt, cr: 0, party: '' },
      { acc: cash, dr: 0, cr: amt, party: cash === '2200' ? party : '' }
    ];
  }
  if (kind === 'collect') {
    return [{ acc: cash, dr: amt, cr: 0, party: '' }, { acc: '1100', dr: 0, cr: amt, party }];
  }
  if (kind === 'pay_supplier') {
    return [{ acc: '2000', dr: amt, cr: 0, party }, { acc: cash, dr: 0, cr: amt, party: '' }];
  }
  if (kind === 'bank_transfer') {
    return $('#sf_bdir').value === 'dep'
      ? [{ acc: '1010', dr: amt, cr: 0 }, { acc: '1000', dr: 0, cr: amt }]
      : [{ acc: '1000', dr: amt, cr: 0 }, { acc: '1010', dr: 0, cr: amt }];
  }
  if (kind === 'capital') return [{ acc: cash, dr: amt, cr: 0 }, { acc: '3000', dr: 0, cr: amt }];
  if (kind === 'withdraw') return [{ acc: '3100', dr: amt, cr: 0 }, { acc: cash, dr: 0, cr: amt }];
  if (kind === 'loan_in') return [{ acc: cash, dr: amt, cr: 0 }, { acc: '2300', dr: 0, cr: amt }];
  if (kind === 'loan_out') return [{ acc: '2300', dr: amt, cr: 0 }, { acc: cash, dr: 0, cr: amt }];
  if (kind === 'fixed_asset') return [{ acc: '1500', dr: amt, cr: 0 }, { acc: cash, dr: 0, cr: amt }];
  if (kind === 'depreciation') return [{ acc: '5500', dr: amt, cr: 0 }, { acc: '1510', dr: 0, cr: amt }];
  return [];
}

export function bindSimpleForm() {
  const f = $('#simpleform');
  if (!f) return;
  const kind = f.dataset.kind;
  const update = () => {
    const lines = buildSimpleEntryLines(kind);
    const alertBox = $('#sf_alerts');
    if (alertBox) alertBox.innerHTML = negCheck(lines).map(w => `<div class="hint">${esc(w)}</div>`).join('');
    const prev = $('#sf_prev');
    if (prev) {
      prev.innerHTML = lines.length
        ? '<b>معاينة القيد:</b><br>' + lines.map(l => `${esc(AN(l.acc))}${l.party ? ' (' + esc(l.party) + ')' : ''} — ${l.dr ? 'مدين: <b>' + money(l.dr) + '</b>' : 'دائن: <b>' + money(l.cr) + '</b>'}`).join('<br>')
        : 'معاينة القيد المحاسبي ستظهر هنا...';
    }
    const balEl = $('#sf_party_bal');
    if (balEl && $('#sf_party')) {
      const pName = $('#sf_party').value.trim();
      if (pName) {
        const b = kind === 'collect' ? partyBal('1100', pName) : -partyBal('2000', pName);
        balEl.textContent = (kind === 'collect' ? 'الرصيد الحالي على العميل: ' : 'الرصيد المستحق للمورد: ') + fm(b) + ' ' + db.settings.cur;
      } else {
        balEl.textContent = '';
      }
    }
  };
  f.addEventListener('input', update);
  f.addEventListener('change', update);
  update();
}

export function submitSimpleEntryForm(ev) {
  ev.preventDefault();
  const kind = ev.target.dataset.kind;
  try {
    const date = $('#sf_date').value || today();
    const desc = $('#sf_desc').value.trim();
    const party = ($('#sf_party')?.value || '').trim();
    if (!desc) throw new Error('يرجى إدخال البيان');
    const lines = buildSimpleEntryLines(kind);
    if (party && kind === 'collect') ensurePartyRecord('customer', party);
    if (party && kind === 'pay_supplier') ensurePartyRecord('supplier', party);
    const e = postEntry(kind, { date, desc, party, lines });
    toast('تم ترحيل السند رقم ' + e.ref);
    FIN_EVENT = null;
    onReqRender();
  } catch (err) {
    toast(err.message || 'تعذر ترحيل العملية', 'err');
  }
}

/* ========== المرتبات والأجور ========== */
function renderPayrollTab() {
  const activeEmps = db.employees.filter(e => e.active !== false);
  return `
    <div class="card">
      <h3><i class="fa-solid fa-user-tie"></i> إدارة الموظفين</h3>
      <form data-action="save-employee" class="frm2">
        <div class="f"><label>اسم الموظف</label><input id="emp_name" required placeholder="الاسم الكامل"></div>
        <div class="f"><label>الوظيفة / القسم</label><input id="emp_job" placeholder="مبيعات / مخزن / محاسبة / سائق"></div>
        <div class="f"><label>الراتب الأساسي</label><input type="number" step="0.01" id="emp_sal" required value="0"></div>
        <div class="f" style="align-self:end"><button class="btn pri">إضافة موظف</button></div>
      </form>
    </div>

    <div class="card">
      <h3><i class="fa-solid fa-money-check-dollar"></i> إعداد وصرف كشف المرتبات الشهري</h3>
      ${activeEmps.length ? `
      <form id="payrollform" data-action="submit-payroll">
        <div class="frm2">
          <div class="f"><label>تاريخ الصرف / الاستحقاق</label><input type="date" id="pr_date" value="${today()}" required></div>
          <div class="f"><label>عن شهر</label><input type="month" id="pr_month" value="${today().slice(0, 7)}" required></div>
          <div class="f"><label>طريقة الصرف</label>
            <select id="pr_pay">
              <option value="1000">صرف نقدي من الخزنة (1000)</option>
              <option value="1010">تحويل من البنك (1010)</option>
              <option value="2210">إثبات استحقاق رواتب دون صرف فوري (2210)</option>
            </select>
          </div>
        </div>
        <div class="tw">
          <table class="t" id="prtbl">
            <thead><tr><th>الموظف</th><th>الوظيفة</th><th class="num">الأساسي</th><th class="num">الحوافز</th><th class="num">الخصومات</th><th class="num">صافي المستحق</th></tr></thead>
            <tbody>
              ${activeEmps.map(e => `
                <tr data-emp-id="${e.id}" data-emp-name="${esc(e.name)}" data-emp-job="${esc(e.jobTitle)}">
                  <td><b>${esc(e.name)}</b></td><td>${esc(e.jobTitle)}</td>
                  <td><input class="pbase num" type="number" step="0.01" value="${e.baseSalary || 0}"></td>
                  <td><input class="pbonus num" type="number" step="0.01" value="0"></td>
                  <td><input class="pdeduct num" type="number" step="0.01" value="0"></td>
                  <td class="num pnet"><b>${money(e.baseSalary || 0)}</b></td>
                </tr>`).join('')}
            </tbody>
            <tfoot><tr><td colspan="5">إجمالي صافي كشف المرتبات</td><td class="num" id="pr_total">0.00</td></tr></tfoot>
          </table>
        </div>
        <div style="margin-top:12px"><button class="btn pri">اعتماد وترحيل كشف المرتبات</button></div>
      </form>` : `<p class="mu">أضف موظفاً واحداً على الأقل لإعداد كشف المرتبات.</p>`}
    </div>
  `;
}

export function bindPayrollForm() {
  const form = $('#payrollform');
  if (!form) return;
  const recalc = () => {
    let total = 0;
    $('#prtbl tbody tr').forEach(tr => {
      const b = Math.max(0, r2(num(tr.querySelector('.pbase').value)));
      const bn = Math.max(0, r2(num(tr.querySelector('.pbonus').value)));
      const dd = Math.max(0, r2(num(tr.querySelector('.pdeduct').value)));
      const net = Math.max(0, r2(b + bn - dd));
      tr.querySelector('.pnet').innerHTML = `<b>${money(net)}</b>`;
      total = r2(total + net);
    });
    if ($('#pr_total')) $('#pr_total').textContent = money(total);
  };
  form.addEventListener('input', recalc);
  recalc();
}

export function saveEmployeeForm(ev) {
  ev.preventDefault();
  try {
    upsertEmployee({
      name: $('#emp_name').value,
      jobTitle: $('#emp_job').value,
      baseSalary: $('#emp_sal').value
    });
    toast('تمت إضافة الموظف');
    onReqRender();
  } catch (err) {
    toast(err.message, 'err');
  }
}

export function submitPayrollForm(ev) {
  ev.preventDefault();
  try {
    const rows = [];
    $('#prtbl tbody tr').forEach(tr => {
      rows.push({
        empId: tr.dataset.empId,
        name: tr.dataset.empName,
        jobTitle: tr.dataset.empJob,
        base: tr.querySelector('.pbase').value,
        bonus: tr.querySelector('.pbonus').value,
        deduct: tr.querySelector('.pdeduct').value
      });
    });
    const { entry } = executePayrollRun({
      date: $('#pr_date').value,
      monthLabel: $('#pr_month').value,
      payAcc: $('#pr_pay').value,
      rows
    });
    toast('تم ترحيل كشف المرتبات رقم ' + entry.ref);
    onReqRender();
  } catch (err) {
    toast(err.message, 'err');
  }
}

/* ========== القيد اليدوي ========== */
function renderManualJournalTab() {
  return `
    <div class="card">
      <h3><i class="fa-solid fa-book-journal-whills"></i> قيد يومية يدوي (للمحاسبين)</h3>
      <form id="mform" data-action="submit-manual-entry">
        <div class="frm2">
          <div class="f"><label>التاريخ</label><input type="date" id="m_date" value="${today()}" required></div>
          <div class="f"><label>البيان / الوصف</label><input id="m_desc" required placeholder="مثال: قيد تسوية أو رصيد افتتاحي"></div>
        </div>
        <div class="tw">
          <table class="t" id="mlines">
            <thead><tr><th>الحساب</th><th>الطرف (عميل/مورد)</th><th class="num">مدين</th><th class="num">دائن</th><th>حذف</th></tr></thead>
            <tbody></tbody>
            <tfoot><tr><td colspan="2">الإجمالي (يجب أن يتساوى المدين والدائن)</td><td class="num" id="mdr">0.00</td><td class="num" id="mcr">0.00</td><td></td></tr></tfoot>
          </table>
        </div>
        <div style="margin:10px 0"><button type="button" class="btn sec sm" data-action="add-manual-row"><i class="fa-solid fa-plus"></i> إضافة سطر</button></div>
        <div id="malerts"></div>
        <button class="btn pri">اعتماد وترحيل القيد</button>
      </form>
    </div>
  `;
}

export function addManualRow() {
  const tb = $('#mlines tbody');
  if (!tb) return;
  const opts = db.accounts.map(a => `<option value="${a.c}">${esc(a.c + ' - ' + a.n)}</option>`).join('');
  const tr = document.createElement('tr');
  tr.innerHTML = `
    <td><select class="macc">${opts}</select></td>
    <td><input class="mparty" placeholder="اختياري"></td>
    <td><input class="mdr num" type="text" value="0"></td>
    <td><input class="mcr num" type="text" value="0"></td>
    <td><button type="button" class="btn dng sm" data-action="remove-manual-row" aria-label="حذف"><i class="fa-solid fa-trash"></i></button></td>
  `;
  tb.appendChild(tr);
  tr.querySelectorAll('input,select').forEach(el => el.addEventListener('input', calcManual));
}

export function calcManual() {
  const tb = $('#mlines tbody');
  if (!tb) return [];
  let dr = 0, cr = 0;
  const lines = [];
  tb.querySelectorAll('tr').forEach(tr => {
    const acc = tr.querySelector('.macc').value;
    const party = tr.querySelector('.mparty').value.trim();
    const d = r2(num(tr.querySelector('.mdr').value));
    const c = r2(num(tr.querySelector('.mcr').value));
    dr = r2(dr + d);
    cr = r2(cr + c);
    if (d || c) lines.push({ acc, dr: d, cr: c, party });
  });
  if ($('#mdr')) $('#mdr').textContent = money(dr);
  if ($('#mcr')) $('#mcr').textContent = money(cr);
  const box = $('#malerts');
  if (box) box.innerHTML = negCheck(lines).map(w => `<div class="hint">${esc(w)}</div>`).join('');
  return lines;
}

export function bindManualForm() {
  if (!$('#mlines')) return;
  addManualRow();
  addManualRow();
  calcManual();
}

export function submitManualForm(ev) {
  ev.preventDefault();
  try {
    const lines = calcManual();
    const e = postEntry('manual', {
      date: $('#m_date').value || today(),
      desc: $('#m_desc').value.trim(),
      lines
    });
    toast('تم ترحيل القيد اليدوي رقم ' + e.ref);
    onReqRender();
  } catch (err) {
    toast(err.message, 'err');
  }
}

export { onShowVoucher, onShowPartyStmt, onShowQuote, onShowPO };
