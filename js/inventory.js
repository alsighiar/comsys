import { PAINT_UNITS, PAINT_CATEGORIES } from './constants.js';
import { db, cur, L, save } from './store.js';
import { requirePermission } from './auth.js';
import { postEntry, buildStockAdjustLines } from './accounting.js';
import { r2, norm, num, today, pad } from './utils.js';

const r4 = n => Math.round((Number(n) + Number.EPSILON) * 10000) / 10000;

export function getProduct(id) {
  return db.products.find(p => p.id === Number(id)) || null;
}

export function findProductByNameOrSku(q) {
  const k = norm(q);
  if (!k) return null;
  return db.products.find(p => norm(p.sku) === k || norm(p.name) === k) || null;
}

export function listLowStockProducts() {
  return db.products.filter(p => p.active !== false && Number(p.qty) <= Number(p.minQty || 0));
}

export function getInventoryValuation() {
  let totalCost = 0;
  let totalSell = 0;
  let totalUnits = 0;
  for (const p of db.products) {
    if (p.active === false) continue;
    const q = r2(p.qty || 0);
    totalUnits = r2(totalUnits + q);
    totalCost = r2(totalCost + q * (p.costPrice || 0));
    totalSell = r2(totalSell + q * (p.sellPrice || 0));
  }
  return { totalCost, totalSell, totalUnits };
}

export function upsertProduct(data) {
  requirePermission('inventory_manage', 'إدارة أصناف الدهانات');
  const id = data.id ? Number(data.id) : 0;
  const name = String(data.name || '').trim();
  if (!name) throw new Error('يرجى إدخال اسم الصنف');

  const sku = String(data.sku || '').trim() || ('PNT-' + pad(db.nextProduct, 4));
  const colorCode = String(data.colorCode || '').trim();
  const category = String(data.category || PAINT_CATEGORIES[0]).trim();
  const unit = String(data.unit || PAINT_UNITS[0]).trim();
  const minQty = Math.max(0, r2(num(data.minQty)));
  const costPrice = Math.max(0, r4(num(data.costPrice)));
  const sellPrice = Math.max(0, r2(num(data.sellPrice)));

  const dup = db.products.find(p => p.id !== id && (norm(p.sku) === norm(sku) || (norm(p.name) === norm(name) && norm(p.colorCode) === norm(colorCode) && norm(p.unit) === norm(unit))));
  if (dup) throw new Error('يوجد صنف مسجل بنفس الكود أو الاسم وكود اللون والوحدة');

  if (id) {
    const p = getProduct(id);
    if (!p) throw new Error('الصنف غير موجود');
    p.sku = sku;
    p.name = name;
    p.colorCode = colorCode;
    p.category = category;
    p.unit = unit;
    p.minQty = minQty;
    if (data.costPrice !== undefined && p.qty === 0) p.costPrice = costPrice;
    p.sellPrice = sellPrice;
    if (data.active !== undefined) p.active = Boolean(data.active);
    L('تحديث بيانات الصنف: ' + p.name + ' (' + p.sku + ')');
    save();
    return p;
  }

  const openingQty = Math.max(0, r2(num(data.qty || 0)));
  const product = {
    id: db.nextProduct++,
    sku,
    colorCode,
    name,
    category,
    unit,
    qty: openingQty,
    minQty,
    costPrice,
    sellPrice,
    active: true,
    createdAt: today()
  };
  db.products.push(product);

  if (openingQty > 0) {
    recordStockMove({
      date: today(),
      productId: product.id,
      ref: 'OPEN-' + product.sku,
      type: 'opening',
      qtyIn: openingQty,
      qtyOut: 0,
      unitCost: costPrice,
      balQty: openingQty,
      note: 'رصيد افتتاحي للصنف'
    });
    const openVal = r2(openingQty * costPrice);
    if (openVal > 0 && !data.skipOpeningEntry) {
      postEntry('manual', {
        date: today(),
        desc: 'رصيد افتتاحي مخزون: ' + product.name + ' (' + openingQty + ' ' + product.unit + ')',
        lines: [
          { acc: '1200', dr: openVal, cr: 0, party: '' },
          { acc: '3000', dr: 0, cr: openVal, party: '' }
        ]
      }, { skipPermCheck: true });
    }
  }

  L('إضافة صنف دهان جديد: ' + product.name + ' (' + product.unit + ')');
  save();
  return product;
}

export function recordStockMove({ date, productId, ref, type, qtyIn, qtyOut, unitCost, balQty, note }) {
  db.stockMoves.push({
    id: db.nextStockMove++,
    date: date || today(),
    productId: Number(productId),
    ref: ref || '',
    type,
    qtyIn: r2(qtyIn || 0),
    qtyOut: r2(qtyOut || 0),
    unitCost: r4(unitCost || 0),
    balQty: r2(balQty || 0),
    note: note || '',
    user: cur ? cur.name : 'النظام',
    ts: Date.now()
  });
}

export function validateOutgoingStock(items) {
  const needed = new Map();
  for (const it of items) {
    const pid = Number(it.productId);
    const qty = r2(it.qty);
    if (!pid) throw new Error('يرجى اختيار صنف من كتالوج المخزون في كل سطر');
    if (qty <= 0) throw new Error('الكمية يجب أن تكون أكبر من صفر');
    needed.set(pid, r2((needed.get(pid) || 0) + qty));
  }
  for (const [pid, reqQty] of needed.entries()) {
    const p = getProduct(pid);
    if (!p) throw new Error('الصنف المحدد غير موجود في المخزون');
    if (reqQty > r2(p.qty)) {
      throw new Error(`لا يمكن البيع أو الصرف بالسالب: الكمية المطلوبة من "${p.name}" (${reqQty} ${p.unit}) أكبر من الرصيد المتاح (${r2(p.qty)} ${p.unit})`);
    }
  }
}

export function applyStockIn({ date, ref, type, items, note }) {
  for (const it of items) {
    const p = getProduct(it.productId);
    if (!p) throw new Error('الصنف غير موجود: ' + (it.name || it.productId));
    const qty = r2(it.qty);
    const unitPrice = r4(it.price);
    const oldQty = r2(p.qty);
    const oldVal = oldQty * (p.costPrice || 0);
    const addVal = qty * unitPrice;
    const newQty = r2(oldQty + qty);
    if (type === 'purchase' && newQty > 0) {
      p.costPrice = r4((oldVal + addVal) / newQty);
    }
    p.qty = newQty;
    recordStockMove({
      date,
      productId: p.id,
      ref,
      type,
      qtyIn: qty,
      qtyOut: 0,
      unitCost: type === 'purchase' ? unitPrice : (p.costPrice || 0),
      balQty: p.qty,
      note
    });
  }
}

export function applyStockOut({ date, ref, type, items, note }) {
  validateOutgoingStock(items);
  let totalCogs = 0;
  for (const it of items) {
    const p = getProduct(it.productId);
    const qty = r2(it.qty);
    const oldQty = r2(p.qty);
    const lineCost = r2(qty * (p.costPrice || 0));
    totalCogs = r2(totalCogs + lineCost);
    const newQty = r2(oldQty - qty);

    if (type === 'purchase_return' && newQty > 0) {
      const remVal = Math.max(0, (oldQty * (p.costPrice || 0)) - r2(qty * (it.price || 0)));
      p.costPrice = r4(remVal / newQty);
    }

    p.qty = newQty;
    recordStockMove({
      date,
      productId: p.id,
      ref,
      type,
      qtyIn: 0,
      qtyOut: qty,
      unitCost: p.costPrice || 0,
      balQty: p.qty,
      note
    });
  }
  return totalCogs;
}

export function adjustStock({ date, productId, mode, qtyValue, reason }) {
  requirePermission('inventory_manage', 'تسوية المخزون والتالف');
  const p = getProduct(productId);
  if (!p) throw new Error('يرجى اختيار الصنف');
  const d = date || today();
  const note = String(reason || '').trim();
  if (!note) throw new Error('يرجى إدخال سبب التسوية أو الجرد');

  let direction = 'out';
  let diffQty = 0;

  if (mode === 'damaged') {
    diffQty = r2(num(qtyValue));
    if (diffQty <= 0) throw new Error('كمية التالف / العجز يجب أن تكون أكبر من صفر');
    if (diffQty > r2(p.qty)) {
      throw new Error(`كمية التالف (${diffQty}) أكبر من الرصيد المتاح (${r2(p.qty)} ${p.unit})`);
    }
    direction = 'out';
  } else {
    const actualQty = r2(num(qtyValue));
    if (actualQty < 0) throw new Error('الكمية الفعلية لا يمكن أن تكون سالبة');
    const delta = r2(actualQty - r2(p.qty));
    if (delta === 0) throw new Error('الكمية الفعلية مطابقة للرصيد الحالي ولا توجد فروق');
    if (delta > 0) {
      direction = 'in';
      diffQty = delta;
    } else {
      direction = 'out';
      diffQty = r2(-delta);
    }
  }

  const amount = r2(diffQty * (p.costPrice || 0));
  const lines = buildStockAdjustLines({ direction, amount });

  let entry = null;
  if (amount > 0 && lines.length) {
    entry = postEntry('shortage', {
      date: d,
      desc: (mode === 'damaged' ? 'تالف / عجز مخزون: ' : 'تسوية جرد مخزني: ') + p.name + ' (' + (direction === 'in' ? '+' : '-') + diffQty + ' ' + p.unit + ') — ' + note,
      lines
    }, { skipPermCheck: true });
  }

  p.qty = direction === 'in' ? r2(p.qty + diffQty) : r2(p.qty - diffQty);
  recordStockMove({
    date: d,
    productId: p.id,
    ref: entry ? entry.ref : ('ADJ-' + p.sku),
    type: mode === 'damaged' ? 'damaged' : 'count_adjust',
    qtyIn: direction === 'in' ? diffQty : 0,
    qtyOut: direction === 'out' ? diffQty : 0,
    unitCost: p.costPrice || 0,
    balQty: p.qty,
    note
  });

  L(`تسوية مخزون (${p.name}): ${direction === 'in' ? '+' : '-'}${diffQty} ${p.unit} — ${note}`);
  save();
  return { product: p, entry, diffQty, direction, amount };
}

/* ========== العملاء والموردون ========== */
export function listParties(type) {
  return db.parties.filter(p => !type || p.type === type);
}

export function ensurePartyRecord(type, name) {
  const clean = String(name || '').trim();
  if (!clean) return null;
  const existing = db.parties.find(p => p.type === type && norm(p.name) === norm(clean));
  if (existing) return existing;
  const party = {
    id: db.nextParty++,
    type,
    name: clean,
    phone: '',
    address: '',
    notes: '',
    createdAt: today()
  };
  db.parties.push(party);
  return party;
}

export function upsertParty(data) {
  const type = data.type === 'supplier' ? 'supplier' : 'customer';
  requirePermission(type === 'supplier' ? 'suppliers_manage' : 'customers_manage', type === 'supplier' ? 'إدارة الموردين' : 'إدارة العملاء');
  const id = data.id ? Number(data.id) : 0;
  const name = String(data.name || '').trim();
  if (!name) throw new Error('يرجى إدخال الاسم');

  const dup = db.parties.find(p => p.id !== id && p.type === type && norm(p.name) === norm(name));
  if (dup) throw new Error('الاسم مسجل بالفعل في قائمة ' + (type === 'supplier' ? 'الموردين' : 'العملاء'));

  if (id) {
    const p = db.parties.find(x => x.id === id);
    if (!p) throw new Error('السجل غير موجود');
    p.name = name;
    p.phone = String(data.phone || '').trim();
    p.address = String(data.address || '').trim();
    p.notes = String(data.notes || '').trim();
    L('تحديث بيانات ' + (type === 'supplier' ? 'المورد' : 'العميل') + ': ' + name);
    save();
    return p;
  }

  const p = {
    id: db.nextParty++,
    type,
    name,
    phone: String(data.phone || '').trim(),
    address: String(data.address || '').trim(),
    notes: String(data.notes || '').trim(),
    createdAt: today()
  };
  db.parties.push(p);
  L('إضافة ' + (type === 'supplier' ? 'مورد' : 'عميل') + ' جديد: ' + name);
  save();
  return p;
}
