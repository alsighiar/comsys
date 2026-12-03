import { ROLES } from './constants.js';
import { db, cur, load, L, exportBackup, importBackup } from './store.js';
import { $, esc, closeModal, printDoc, toast } from './utils.js';
import { can, hasPermission, canRoute, doLogin, changePw, logout, savePw, resetIdle } from './auth.js';
import { reverseEntry } from './accounting.js';
import { cancelQuote, setPurchaseOrderStatus } from './commercial.js';
import {
  viewDash, viewReports, setReportPeriod, setReportType, setInvFilterProd, setDashMonths, exportCurrentReportCSV
} from './reports.js';
import {
  registerOpsCallbacks, viewSales, viewPurchases, viewInventory, viewFinance,
  setSalesTab, setPurTab, setInvTab, setFinTab, setFinEvent, setInvSearch, getActiveDocKind,
  addDocRow, bindDocForm, calcDocRows, submitDocForm, convertQuoteToSale, convertPOToPurchase,
  savePartyForm, openQuickAddProductModal, openEditProductModal,
  saveProductForm, saveProductModal, updateProductModal, submitStockAdjustForm,
  bindSimpleForm, submitSimpleEntryForm, bindPayrollForm, saveEmployeeForm, submitPayrollForm,
  addManualRow, calcManual, bindManualForm, submitManualForm
} from './views_ops.js';
import {
  viewJournal, viewLedger, viewAccounts, viewUsers, viewLog, viewSettings,
  setRenderCallback, setSearch, setJournalFilter, clearJournalFilters,
  setLedgerAccount, setLedgerPeriod, addUser, toggleUser, saveSettings,
  openBackupModal, showVoucher, showQuotePrint, showPOPrint, showPartyStatementModal
} from './views.js';

let route = 'dash';

const NAV_SECTIONS = [
  {
    title: 'الرئيسية والعمليات التجارية',
    items: [
      { r: 'dash', i: 'fa-solid fa-chart-pie', t: 'لوحة التحكم' },
      { r: 'sales', i: 'fa-solid fa-cart-shopping', t: 'المبيعات والعملاء' },
      { r: 'purchases', i: 'fa-solid fa-truck-ramp-box', t: 'المشتريات والموردون' },
      { r: 'inventory', i: 'fa-solid fa-boxes-stacked', t: 'المخازن والدهانات' },
      { r: 'finance', i: 'fa-solid fa-wallet', t: 'المصروفات والمرتبات' }
    ]
  },
  {
    title: 'المحاسبة والتقارير',
    items: [
      { r: 'journal', i: 'fa-solid fa-book-journal-whills', t: 'دفتر اليومية' },
      { r: 'ledger', i: 'fa-solid fa-book-open', t: 'الأستاذ العام' },
      { r: 'reports', i: 'fa-solid fa-chart-column', t: 'التقارير والتحليلات' },
      { r: 'accounts', i: 'fa-solid fa-scale-balanced', t: 'دليل الحسابات' }
    ]
  },
  {
    title: 'الإدارة والرقابة والنظام',
    items: [
      { r: 'users', i: 'fa-solid fa-users-gear', t: 'المستخدمون والصلاحيات' },
      { r: 'log', i: 'fa-solid fa-shield-halved', t: 'سجل الرقابة' },
      { r: 'settings', i: 'fa-solid fa-gear', t: 'الإعدادات والنسخ الاحتياطي' }
    ]
  }
];

function visibleSections() {
  return NAV_SECTIONS
    .map(sec => ({ title: sec.title, items: sec.items.filter(x => canRoute(x.r)) }))
    .filter(sec => sec.items.length > 0);
}

function navItems() {
  return visibleSections().flatMap(sec => sec.items);
}

export function go(nextRoute) {
  if (!cur) return false;
  if (!canRoute(nextRoute)) {
    L('محاولة وصول غير مصرح به للمسار: ' + nextRoute);
    toast('ليس لديك صلاحية للوصول إلى هذه الشاشة', 'err');
    const allowed = navItems();
    if (allowed.length) route = allowed[0].r;
    if (window.location && window.location.hash !== '#' + route) {
      try { history.replaceState(null, '', '#' + route); } catch (e) {}
    }
    render(true);
    return false;
  }
  route = nextRoute;
  if (window.location && window.location.hash !== '#' + route) {
    try { history.replaceState(null, '', '#' + route); } catch (e) {}
  }
  setDrawerOpen(false);
  render(true);
  return true;
}

function setDrawerOpen(open, returnFocus = false) {
  const side = $('#side');
  const toggle = $('.burger');
  side.classList.toggle('open', open);
  document.body.classList.toggle('drawer-open', open);
  $('#drawer-backdrop').hidden = !open;
  toggle.setAttribute('aria-expanded', String(open));
  toggle.setAttribute('aria-label', open ? 'إغلاق القائمة' : 'فتح القائمة');
  if (returnFocus) toggle.focus();
}

function render(animate = false) {
  if (!cur) return;
  $('#sname').textContent = db.settings.store || 'شركة دهانات';
  $('#uinfo').textContent = cur.name + ' — ' + (ROLES[cur.role] ? ROLES[cur.role].n : cur.role);
  const btnBackup = $('#btn-backup');
  if (btnBackup) btnBackup.hidden = !hasPermission('backup');

  const sections = visibleSections();
  const items = sections.flatMap(sec => sec.items);
  if (!items.some(x => x.r === route)) {
    route = items[0] ? items[0].r : 'dash';
  }
  $('#nav').innerHTML = sections.map(sec => `
    <div class="nav-sec">
      <div class="nav-sec-title">${esc(sec.title)}</div>
      ${sec.items.map(x => `<a href="#${x.r}" data-route="${x.r}" class="${x.r === route ? 'on' : ''}"><i class="${x.i}" aria-hidden="true"></i><span>${esc(x.t)}</span></a>`).join('')}
    </div>
  `).join('');
  const curItem = items.find(x => x.r === route) || { t: 'النظام المحاسبي' };
  $('#ptitle').textContent = curItem.t;

  const main = $('#main');
  try {
    if (route === 'dash') main.innerHTML = viewDash();
    else if (route === 'sales') main.innerHTML = viewSales();
    else if (route === 'purchases') main.innerHTML = viewPurchases();
    else if (route === 'inventory') main.innerHTML = viewInventory();
    else if (route === 'finance') main.innerHTML = viewFinance();
    else if (route === 'journal') main.innerHTML = viewJournal();
    else if (route === 'ledger') main.innerHTML = viewLedger();
    else if (route === 'reports') main.innerHTML = viewReports();
    else if (route === 'accounts') main.innerHTML = viewAccounts();
    else if (route === 'users') main.innerHTML = viewUsers();
    else if (route === 'log') main.innerHTML = viewLog();
    else if (route === 'settings') main.innerHTML = viewSettings();
  } catch (err) {
    main.innerHTML = `<div class="card"><div class="err">${esc(err.message || 'غير مصرح بالوصول')}</div></div>`;
  }

  // Post-render dynamic bindings
  const activeState = getActiveDocKind();
  if ((route === 'sales' && ['sale', 'quote', 'sale_return'].includes(activeState.SALES_TAB)) ||
      (route === 'purchases' && ['purchase', 'po', 'purchase_return'].includes(activeState.PUR_TAB))) {
    bindDocForm();
  }
  if ((route === 'sales' && activeState.SALES_TAB === 'collect') ||
      (route === 'purchases' && activeState.PUR_TAB === 'pay_supplier') ||
      (route === 'finance' && activeState.FIN_TAB === 'other' && activeState.FIN_EVENT)) {
    bindSimpleForm();
  }
  if (route === 'finance' && activeState.FIN_TAB === 'payroll') bindPayrollForm();
  if (route === 'finance' && activeState.FIN_TAB === 'manual') bindManualForm();

  if (animate) {
    main.classList.remove('route-enter');
    void main.offsetWidth;
    main.classList.add('route-enter');
  } else {
    main.classList.remove('route-enter');
  }
}

function afterLogin() {
  const menu = navItems();
  if (!menu.some(x => x.r === route)) route = menu[0] ? menu[0].r : 'dash';
  render(true);
}

function onSubmit(event) {
  const form = event.target.closest('form[data-action]');
  if (!form) return;
  event.preventDefault();
  const actions = {
    login: () => doLogin(event, afterLogin),
    'save-password': () => savePw(event),
    'submit-doc': () => submitDocForm(event),
    'submit-simple-entry': () => submitSimpleEntryForm(event),
    'save-party': () => savePartyForm(event),
    'save-product': () => saveProductForm(event),
    'save-product-modal': () => saveProductModal(event),
    'update-product-modal': () => updateProductModal(event),
    'submit-stock-adjust': () => submitStockAdjustForm(event),
    'save-employee': () => saveEmployeeForm(event),
    'submit-payroll': () => submitPayrollForm(event),
    'submit-manual-entry': () => submitManualForm(event),
    'add-user': () => addUser(event),
    'save-settings': () => saveSettings(event)
  };
  const handler = actions[form.dataset.action];
  if (handler) handler();
}

function onClick(event) {
  const routeLink = event.target.closest('[data-route]');
  if (routeLink) {
    event.preventDefault();
    go(routeLink.dataset.route);
    return;
  }
  const action = event.target.closest('[data-action]');
  if (action) {
    const act = action.dataset.action;
    const actions = {
      'toggle-menu': () => setDrawerOpen(!$('#side').classList.contains('open')),
      'close-menu': () => setDrawerOpen(false, true),
      'change-password': () => changePw(),
      'open-backup': () => openBackupModal(),
      logout: () => { setDrawerOpen(false); logout(); },
      'close-modal': () => closeModal(),
      'quick-route': () => go(action.dataset.targetRoute),
      'sales-tab': () => { setSalesTab(action.dataset.tab); render(true); },
      'pur-tab': () => { setPurTab(action.dataset.tab); render(true); },
      'inv-tab': () => { setInvTab(action.dataset.tab); render(true); },
      'fin-tab': () => { setFinTab(action.dataset.tab); render(true); },
      'start-fin-event': () => { setFinEvent(action.dataset.event); render(true); },
      'clear-fin-event': () => { setFinEvent(null); render(); },
      'add-doc-row': () => addDocRow(),
      'remove-doc-row': () => { action.closest('tr').remove(); calcDocRows(); },
      'quick-add-product': () => openQuickAddProductModal(),
      'edit-product': () => openEditProductModal(action.dataset.id),
      'view-quote': () => showQuotePrint(action.dataset.id),
      'convert-quote': () => convertQuoteToSale(action.dataset.id),
      'cancel-quote': () => { cancelQuote(action.dataset.id); render(); },
      'view-po': () => showPOPrint(action.dataset.id),
      'approve-po': () => { setPurchaseOrderStatus(action.dataset.id, 'approved'); toast('تم اعتماد أمر الشراء'); render(); },
      'cancel-po': () => { setPurchaseOrderStatus(action.dataset.id, 'cancelled'); toast('تم إلغاء أمر الشراء'); render(); },
      'convert-po': () => convertPOToPurchase(action.dataset.id),
      'party-stmt': () => showPartyStatementModal(action.dataset.acc, action.dataset.party),
      'add-manual-row': () => addManualRow(),
      'remove-manual-row': () => { action.closest('tr').remove(); calcManual(); },
      'view-voucher': () => showVoucher(Number(action.dataset.entryId)),
      'reverse-entry': () => {
        try { reverseEntry(Number(action.dataset.entryId), can, render); }
        catch (err) { toast(err.message, 'err'); }
      },
      'clear-search': () => { clearJournalFilters(); render(); },
      report: () => { setReportType(action.dataset.report); render(true); },
      'print-report': () => printDoc(false),
      'export-report-csv': () => {
        try { exportCurrentReportCSV(); }
        catch (err) { toast(err.message, 'err'); }
      },
      'toggle-user': () => toggleUser(Number(action.dataset.userId)),
      'export-backup': () => exportBackup(),
      'print-voucher': () => printDoc(true)
    };
    const handler = actions[act];
    if (handler) {
      try {
        handler();
      } catch (err) {
        toast(err && err.message ? err.message : 'تعذر تنفيذ الإجراء المطلوب', 'err');
      }
    }
  }
  if (event.target === $('#mbg')) closeModal();
  const side = $('#side');
  if (side.classList.contains('open') && !side.contains(event.target) && (!action || action.dataset.action !== 'toggle-menu')) {
    setDrawerOpen(false);
  }
}

document.addEventListener('submit', onSubmit);
document.addEventListener('click', onClick);
document.addEventListener('change', event => {
  if (event.target.matches('[data-action="toggle-password"]')) {
    $('#lp').type = event.target.checked ? 'text' : 'password';
  } else if (event.target.matches('[data-action="ledger-account"]')) {
    setLedgerAccount(event.target.value);
    render();
  } else if (event.target.matches('[data-action="set-ledger-period"]')) {
    setLedgerPeriod(event.target.dataset.period, event.target.value);
    render();
  } else if (event.target.matches('[data-action="set-period"]')) {
    setReportPeriod(event.target.dataset.period, event.target.value);
    render();
  } else if (event.target.matches('[data-action="set-dash-months"]')) {
    setDashMonths(event.target.value);
    render();
  } else if (event.target.matches('[data-action="inv-filter-prod"]')) {
    setInvFilterProd(event.target.value);
    render();
  } else if (event.target.matches('[data-action="journal-filter"]')) {
    setJournalFilter(event.target.dataset.key, event.target.value);
    render();
  } else if (event.target.matches('[data-action="import-backup"]')) {
    importBackup(event, render);
  }
});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && $('#side').classList.contains('open')) setDrawerOpen(false, true);
});
window.addEventListener('resize', () => {
  if (window.innerWidth > 992 && $('#side').classList.contains('open')) setDrawerOpen(false);
});
window.addEventListener('hashchange', () => {
  if (!cur) return;
  const target = (window.location.hash || '').replace(/^#/, '');
  if (target && target !== route) go(target);
});
document.addEventListener('input', event => {
  if (event.target.matches('[data-action="search-journal"]')) {
    const pos = event.target.selectionStart;
    setSearch(event.target.value);
    render();
    const el = $('[data-action="search-journal"]');
    if (el) {
      el.focus();
      if (typeof pos === 'number' && el.setSelectionRange) el.setSelectionRange(pos, pos);
    }
  } else if (event.target.matches('[data-action="search-inv"]')) {
    const pos = event.target.selectionStart;
    setInvSearch(event.target.value);
    render();
    const el = $('[data-action="search-inv"]');
    if (el) {
      el.focus();
      if (typeof pos === 'number' && el.setSelectionRange) el.setSelectionRange(pos, pos);
    }
  }
});
['click', 'keydown', 'mousemove', 'scroll'].forEach(ev => document.addEventListener(ev, resetIdle, { passive: true }));

setRenderCallback(render);
registerOpsCallbacks({
  render,
  showVoucher,
  showPartyStmt: showPartyStatementModal,
  showQuote: showQuotePrint,
  showPO: showPOPrint
});

load();
$('#lstore').textContent = db.settings.store || 'شركة دهانات';
