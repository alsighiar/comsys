import { db, cur, L, save } from './store.js';
import { requirePermission } from './auth.js';
import {
  postEntry, buildSaleLines, buildPurchaseLines,
  buildSaleReturnLines, buildPurchaseReturnLines, buildPayrollLines
} from './accounting.js';
import {
  getProduct, validateOutgoingStock, applyStockIn, applyStockOut, ensurePartyRecord
} from './inventory.js';
import { r2, num, today, pad, money } from './utils.js';

function normalizeDocumentItems(rawItems) {
  const items = [];
  for (const row of rawItems || []) {
    const qty = r2(num(row.qty));
    const price = r2(num(row.price));
    const product = row.productId ? getProduct(row.productId) : null;
    const name = product ? product.name : String(row.name || '').trim();
    if (!product) throw new Error('يرجى اختيار صنف دهان من الكتالوج في جميع البنود');
    if (qty <= 0) throw new Error(`الكمية للصنف "${name}" يجب أن تكون أكبر من صفر`);
    if (price < 0) throw new Error(`السعر للصنف "${name}" غير صحيح`);
    items.push({
      productId: product.id,
      sku: product.sku,
      colorCode: product.colorCode || '',
      name: product.name,
      unit: product.unit,
      qty,
      price,
      total: r2(qty * price)
    });
  }
  if (!items.length) throw new Error('يرجى إضافة صنف واحد على الأقل');
  return items;
}

function calcTotals(items, vatRate) {
  const sub = r2(items.reduce((s, it) => s + it.total, 0));
  const vr = Math.max(0, r2(num(vatRate)));
  const vat = r2(sub * (vr / 100));
  const total = r2(sub + vat);
  return { sub, vatRate: vr, vat, total };
}

/* ========== دورة المبيعات ========== */
export function createQuote({ date, validUntil, customerName, vatRate, items, notes }) {
  requirePermission('sales_quote', 'إنشاء عرض سعر');
  const cleanCustomer = String(customerName || '').trim();
  if (!cleanCustomer) throw new Error('يرجى تحديد اسم العميل لعرض السعر');
  const normItems = normalizeDocumentItems(items);
  const totals = calcTotals(normItems, vatRate);
  ensurePartyRecord('customer', cleanCustomer);

  db.counters.qt = (db.counters.qt || 0) + 1;
  const q = {
    id: db.nextQuote++,
    ref: 'QT-' + pad(db.counters.qt, 5),
    date: date || today(),
    validUntil: validUntil || today(),
    customerName: cleanCustomer,
    items: normItems,
    ...totals,
    notes: String(notes || '').trim(),
    status: 'open',
    convertedEntryId: null,
    user: cur ? cur.name : 'النظام',
    ts: Date.now()
  };
  db.quotes.unshift(q);
  L('إنشاء عرض سعر رقم ' + q.ref + ' للعميل ' + cleanCustomer + ' بقيمة ' + money(q.total));
  save();
  return q;
}

export function cancelQuote(quoteId) {
  requirePermission('sales_quote', 'إلغاء عرض سعر');
  const q = db.quotes.find(x => x.id === Number(quoteId));
  if (!q || q.status === 'converted') return null;
  q.status = 'cancelled';
  L('إلغاء عرض السعر رقم ' + q.ref);
  save();
  return q;
}

export function executeSale({ date, desc, party, payAcc, vatRate, items, quoteId }) {
  requirePermission('add_sale', 'ترحيل فاتورة مبيعات');
  const cleanParty = String(party || '').trim();
  if (payAcc === '1100' && !cleanParty) {
    throw new Error('يرجى تحديد اسم العميل عند البيع الآجل');
  }
  const normItems = normalizeDocumentItems(items);
  validateOutgoingStock(normItems);

  const totals = calcTotals(normItems, vatRate);
  if (totals.total <= 0) throw new Error('إجمالي الفاتورة يجب أن يكون أكبر من صفر');

  if (cleanParty) ensurePartyRecord('customer', cleanParty);

  const refPreview = 'INV-S-' + pad((db.counters.sale || 0) + 1, 5);
  const cogs = applyStockOut({
    date: date || today(),
    ref: refPreview,
    type: 'sale',
    items: normItems,
    note: cleanParty ? ('بيع للعميل: ' + cleanParty) : 'بيع نقدي / معرض'
  });

  const lines = buildSaleLines({
    payAcc,
    party: cleanParty,
    sub: totals.sub,
    vat: totals.vat,
    total: totals.total,
    cogs
  });

  const entry = postEntry('sale', {
    date: date || today(),
    desc: String(desc || '').trim() || ('فاتورة مبيعات دهانات' + (cleanParty ? ' - ' + cleanParty : '')),
    party: cleanParty,
    payAcc,
    lines,
    items: normItems,
    sum: { ...totals, cogs }
  }, { quoteId: quoteId || null, skipPermCheck: true });

  if (quoteId) {
    const q = db.quotes.find(x => x.id === Number(quoteId));
    if (q) {
      q.status = 'converted';
      q.convertedEntryId = entry.id;
    }
  }
  save();
  return entry;
}

export function executeSaleReturn({ date, desc, party, settleAcc, vatRate, items }) {
  requirePermission('sale_return', 'تسجيل مرتجع مبيعات');
  const cleanParty = String(party || '').trim();
  if (settleAcc === '1100' && !cleanParty) {
    throw new Error('يرجى تحديد اسم العميل عند تسوية المرتجع على حسابه');
  }
  const normItems = normalizeDocumentItems(items);
  const totals = calcTotals(normItems, vatRate);
  if (totals.total <= 0) throw new Error('إجمالي المرتجع يجب أن يكون أكبر من صفر');

  if (cleanParty) ensurePartyRecord('customer', cleanParty);

  let cogs = 0;
  for (const it of normItems) {
    const p = getProduct(it.productId);
    cogs = r2(cogs + it.qty * (p ? (p.costPrice || 0) : 0));
  }

  const refPreview = 'SR-' + pad((db.counters.sale_return || 0) + 1, 5);
  applyStockIn({
    date: date || today(),
    ref: refPreview,
    type: 'sale_return',
    items: normItems,
    note: cleanParty ? ('مرتجع من العميل: ' + cleanParty) : 'مرتجع مبيعات'
  });

  const lines = buildSaleReturnLines({
    settleAcc,
    party: cleanParty,
    sub: totals.sub,
    vat: totals.vat,
    total: totals.total,
    cogs
  });

  const entry = postEntry('sale_return', {
    date: date || today(),
    desc: String(desc || '').trim() || ('مرتجع مبيعات' + (cleanParty ? ' - ' + cleanParty : '')),
    party: cleanParty,
    payAcc: settleAcc,
    lines,
    items: normItems,
    sum: { ...totals, cogs }
  }, { skipPermCheck: true });

  save();
  return entry;
}

/* ========== دورة المشتريات ========== */
export function createPurchaseOrder({ date, expectedDate, supplierName, vatRate, items, notes }) {
  requirePermission('po', 'إنشاء أمر شراء');
  const cleanSupplier = String(supplierName || '').trim();
  if (!cleanSupplier) throw new Error('يرجى تحديد اسم المورد لأمر الشراء');
  const normItems = normalizeDocumentItems(items);
  const totals = calcTotals(normItems, vatRate);
  ensurePartyRecord('supplier', cleanSupplier);

  db.counters.po = (db.counters.po || 0) + 1;
  const po = {
    id: db.nextPO++,
    ref: 'PO-' + pad(db.counters.po, 5),
    date: date || today(),
    expectedDate: expectedDate || today(),
    supplierName: cleanSupplier,
    items: normItems,
    ...totals,
    notes: String(notes || '').trim(),
    status: 'pending',
    convertedEntryId: null,
    user: cur ? cur.name : 'النظام',
    ts: Date.now()
  };
  db.purchaseOrders.unshift(po);
  L('إنشاء أمر شراء رقم ' + po.ref + ' للمورد ' + cleanSupplier + ' بقيمة ' + money(po.total));
  save();
  return po;
}

export function setPurchaseOrderStatus(poId, status) {
  requirePermission('po', 'تحديث حالة أمر شراء');
  const po = db.purchaseOrders.find(x => x.id === Number(poId));
  if (!po || po.status === 'converted') return null;
  po.status = status;
  L(`تحديث حالة أمر الشراء ${po.ref} إلى ${status}`);
  save();
  return po;
}

export function executePurchase({ date, desc, party, payAcc, vatRate, items, poId }) {
  requirePermission('add_purchase', 'ترحيل فاتورة شراء');
  const cleanParty = String(party || '').trim();
  if (payAcc === '2000' && !cleanParty) {
    throw new Error('يرجى تحديد اسم المورد عند الشراء الآجل');
  }
  const normItems = normalizeDocumentItems(items);
  const totals = calcTotals(normItems, vatRate);
  if (totals.total <= 0) throw new Error('إجمالي فاتورة الشراء يجب أن يكون أكبر من صفر');

  if (cleanParty) ensurePartyRecord('supplier', cleanParty);

  const refPreview = 'INV-P-' + pad((db.counters.purchase || 0) + 1, 5);
  applyStockIn({
    date: date || today(),
    ref: refPreview,
    type: 'purchase',
    items: normItems,
    note: cleanParty ? ('شراء من المورد: ' + cleanParty) : 'شراء بضاعة'
  });

  const lines = buildPurchaseLines({
    payAcc,
    party: cleanParty,
    sub: totals.sub,
    vat: totals.vat,
    total: totals.total
  });

  const entry = postEntry('purchase', {
    date: date || today(),
    desc: String(desc || '').trim() || ('فاتورة شراء دهانات' + (cleanParty ? ' - ' + cleanParty : '')),
    party: cleanParty,
    payAcc,
    lines,
    items: normItems,
    sum: totals
  }, { poId: poId || null, skipPermCheck: true });

  if (poId) {
    const po = db.purchaseOrders.find(x => x.id === Number(poId));
    if (po) {
      po.status = 'converted';
      po.convertedEntryId = entry.id;
    }
  }
  save();
  return entry;
}

export function executePurchaseReturn({ date, desc, party, settleAcc, vatRate, items }) {
  requirePermission('purchase_return', 'تسجيل مرتجع مشتريات');
  const cleanParty = String(party || '').trim();
  if (settleAcc === '2000' && !cleanParty) {
    throw new Error('يرجى تحديد اسم المورد عند تسوية المرتجع على حسابه');
  }
  const normItems = normalizeDocumentItems(items);
  validateOutgoingStock(normItems);

  const totals = calcTotals(normItems, vatRate);
  if (totals.total <= 0) throw new Error('إجمالي مرتجع المشتريات يجب أن يكون أكبر من صفر');

  if (cleanParty) ensurePartyRecord('supplier', cleanParty);

  const refPreview = 'PR-' + pad((db.counters.purchase_return || 0) + 1, 5);
  applyStockOut({
    date: date || today(),
    ref: refPreview,
    type: 'purchase_return',
    items: normItems,
    note: cleanParty ? ('مرتجع للمورد: ' + cleanParty) : 'مرتجع مشتريات'
  });

  const lines = buildPurchaseReturnLines({
    settleAcc,
    party: cleanParty,
    sub: totals.sub,
    vat: totals.vat,
    total: totals.total
  });

  const entry = postEntry('purchase_return', {
    date: date || today(),
    desc: String(desc || '').trim() || ('مرتجع مشتريات' + (cleanParty ? ' - ' + cleanParty : '')),
    party: cleanParty,
    payAcc: settleAcc,
    lines,
    items: normItems,
    sum: totals
  }, { skipPermCheck: true });

  save();
  return entry;
}

/* ========== الموظفون والمرتبات ========== */
export function upsertEmployee(data) {
  requirePermission('payroll', 'إدارة بيانات الموظفين');
  const id = data.id ? Number(data.id) : 0;
  const name = String(data.name || '').trim();
  if (!name) throw new Error('يرجى إدخال اسم الموظف');
  const jobTitle = String(data.jobTitle || '').trim() || 'موظف';
  const baseSalary = Math.max(0, r2(num(data.baseSalary)));

  if (id) {
    const e = db.employees.find(x => x.id === id);
    if (!e) throw new Error('الموظف غير موجود');
    e.name = name;
    e.jobTitle = jobTitle;
    e.baseSalary = baseSalary;
    if (data.active !== undefined) e.active = Boolean(data.active);
    L('تحديث بيانات الموظف: ' + name);
    save();
    return e;
  }

  const emp = {
    id: db.nextEmp++,
    name,
    jobTitle,
    baseSalary,
    active: true,
    createdAt: today()
  };
  db.employees.push(emp);
  L('إضافة موظف جديد: ' + name);
  save();
  return emp;
}

export function executePayrollRun({ date, monthLabel, payAcc, rows }) {
  requirePermission('payroll', 'اعتماد وصرف كشف المرتبات');
  const cleanMonth = String(monthLabel || '').trim() || (date || today()).slice(0, 7);
  const validRows = [];
  let totalBase = 0, totalBonus = 0, totalDeduct = 0, totalNet = 0;

  for (const r of rows || []) {
    const name = String(r.name || '').trim();
    const base = Math.max(0, r2(num(r.base)));
    const bonus = Math.max(0, r2(num(r.bonus)));
    const deduct = Math.max(0, r2(num(r.deduct)));
    const net = Math.max(0, r2(base + bonus - deduct));
    if (!name || (base === 0 && bonus === 0 && deduct === 0)) continue;
    validRows.push({
      empId: r.empId ? Number(r.empId) : null,
      name,
      jobTitle: String(r.jobTitle || ''),
      base,
      bonus,
      deduct,
      net
    });
    totalBase = r2(totalBase + base);
    totalBonus = r2(totalBonus + bonus);
    totalDeduct = r2(totalDeduct + deduct);
    totalNet = r2(totalNet + net);
  }

  if (!validRows.length || totalNet <= 0) {
    throw new Error('يرجى إدخال راتب موظف واحد على الأقل بقيمة صافية أكبر من صفر');
  }

  const lines = buildPayrollLines({ payAcc, totalNet, party: 'رواتب ' + cleanMonth });
  const entry = postEntry('payroll', {
    date: date || today(),
    desc: 'كشف رواتب وأجور شهر ' + cleanMonth,
    payAcc,
    lines,
    sum: { totalBase, totalBonus, totalDeduct, totalNet }
  }, { skipPermCheck: true });

  db.counters.pr = (db.counters.pr || 0) + 1;
  const run = {
    id: db.nextPayroll++,
    ref: entry.ref,
    entryId: entry.id,
    date: date || today(),
    monthLabel: cleanMonth,
    payAcc,
    paid: payAcc !== '2210',
    rows: validRows,
    totalBase,
    totalBonus,
    totalDeduct,
    totalNet,
    user: cur ? cur.name : 'النظام',
    ts: Date.now()
  };
  db.payrollRuns.unshift(run);
  L('ترحيل كشف مرتبات ' + cleanMonth + ' بإجمالي صافي ' + money(totalNet));
  save();
  return { run, entry };
}
