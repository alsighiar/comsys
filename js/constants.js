export const KEY = 'paints_accounting_v2';
export const CASH = ['1000', '1010'];

export const ACC = [
  ['1000', 'النقدية بالخزنة', 'asset'],
  ['1010', 'البنك', 'asset'],
  ['1100', 'العملاء (مقاولون / معارض / أفراد)', 'asset'],
  ['1200', 'مخزون الدهانات والخامات', 'asset'],
  ['1300', 'مصروفات مدفوعة مقدماً', 'asset'],
  ['1400', 'ضريبة القيمة المضافة - مدخلات (على المشتريات)', 'asset'],
  ['1500', 'الأصول الثابتة (ماكينات تلوين ومعدات وأثاث)', 'asset'],
  ['1510', 'مجمع إهلاك الأصول الثابتة', 'asset', 'cr'],
  ['2000', 'الموردون (ذمم دائنة)', 'liability'],
  ['2100', 'ضريبة القيمة المضافة - مخرجات (على المبيعات)', 'liability'],
  ['2200', 'مصروفات مستحقة', 'liability'],
  ['2210', 'رواتب وأجور مستحقة', 'liability'],
  ['2300', 'قروض', 'liability'],
  ['3000', 'رأس المال', 'equity'],
  ['3100', 'مسحوبات المالك (جاري)', 'equity', 'dr'],
  ['3200', 'أرباح محتجزة', 'equity'],
  ['4000', 'إيرادات مبيعات الدهانات', 'revenue'],
  ['4100', 'مردودات ومسموحات المبيعات', 'revenue', 'dr'],
  ['4200', 'إيرادات أخرى وفروق جرد', 'revenue'],
  ['5000', 'تكلفة الدهانات والمواد المباعة', 'expense'],
  ['5100', 'الرواتب والأجور', 'expense'],
  ['5200', 'إيجار المعرض والمخزن', 'expense'],
  ['5300', 'كهرباء ومياه وغاز', 'expense'],
  ['5350', 'مصروفات نقل وشحن وتوصيل', 'expense'],
  ['5400', 'مصروفات عمومية وإدارية', 'expense'],
  ['5500', 'مصروف الإهلاك', 'expense'],
  ['5600', 'تالف وعجز مخزون دهانات', 'expense'],
  ['5700', 'مصروفات تسويق ودعاية', 'expense'],
  ['5800', 'عمولات وفوائد بنكية', 'expense']
].map(a => ({ c: a[0], n: a[1], t: a[2], s: a[3] || (['asset', 'expense'].includes(a[2]) ? 'dr' : 'cr') }));

export const TYPES = {
  asset: 'أصول',
  liability: 'التزامات',
  equity: 'حقوق ملكية',
  revenue: 'إيرادات',
  expense: 'مصروفات'
};

export const PAINT_UNITS = [
  'جالون',
  'بستلة',
  'كرتونة',
  'لتر',
  'كيلو',
  'عبوة'
];

export const PAINT_CATEGORIES = [
  'دهانات بلاستيك داخلي',
  'دهانات واجهات خارجية',
  'لاكيه وأخشاب ومعادن',
  'إيبوكسي وعزل',
  'معجون وتأسيس وبرايمر',
  'مذيبات وتنر وملونات',
  'أدوات دهان وإكسسوارات'
];

export const ROLES = {
  admin: {
    n: 'مدير النظام / المحاسب الرئيسي',
    p: ['*'],
    d: 'كافة الصلاحيات: إدارة المستخدمين، الإعدادات، النسخ الاحتياطي، المبيعات، المشتريات، المخازن، المرتبات، القيود والتقارير المالية.'
  },
  accountant: {
    n: 'محاسب مالي',
    p: [
      'dash', 'sales_quote', 'add_sale', 'sale_return', 'collect', 'customers_view', 'customers_manage',
      'po', 'add_purchase', 'purchase_return', 'pay_supplier', 'suppliers_view', 'suppliers_manage',
      'inventory_view', 'inventory_manage', 'add_other', 'payroll', 'manual',
      'journal', 'ledger', 'accounts', 'reverse',
      'reports', 'reports_sales', 'reports_purchases', 'reports_inventory', 'reports_cash', 'reports_financial',
      'log', 'backup'
    ],
    d: 'إدارة العمليات المالية والمحاسبية، اعتماد أوامر الشراء، المرتبات، دفتر اليومية والأستاذ العام، عكس القيود، وكافة التقارير.'
  },
  warehouse: {
    n: 'أمين مخزن / مشتريات',
    p: [
      'dash', 'po', 'add_purchase', 'purchase_return',
      'suppliers_view', 'suppliers_manage',
      'inventory_view', 'inventory_manage',
      'reports', 'reports_purchases', 'reports_inventory'
    ],
    d: 'إدارة كتالوج الدهانات والأرصدة، أوامر وفواتير الشراء ومرتجعاتها، تسوية التالف والعجز والجرد، وتقارير المخزون والمشتريات.'
  },
  sales: {
    n: 'مبيعات',
    p: [
      'dash', 'sales_quote', 'add_sale', 'sale_return', 'collect',
      'customers_view', 'customers_manage', 'inventory_view',
      'reports', 'reports_sales', 'reports_inventory'
    ],
    d: 'إصدار عروض الأسعار وفواتير المبيعات ومرتجعاتها، سندات التحصيل، متابعة العملاء، والاطلاع على المخزون وتقارير المبيعات.'
  },
  cashier: {
    n: 'كاشير / أمين خزنة',
    p: [
      'dash', 'add_sale', 'sale_return', 'collect', 'pay_supplier',
      'customers_view', 'suppliers_view', 'inventory_view',
      'reports', 'reports_sales', 'reports_cash'
    ],
    d: 'فواتير البيع النقدي، سندات القبض من العملاء وسندات الصرف للموردين، ومتابعة حركة الخزينة.'
  },
  purchaser: {
    n: 'مسؤول مشتريات / مخزن (موروث)',
    p: [
      'dash', 'po', 'add_purchase', 'purchase_return',
      'suppliers_view', 'suppliers_manage',
      'inventory_view', 'inventory_manage', 'journal',
      'reports', 'reports_purchases', 'reports_inventory'
    ],
    d: 'صلاحيات المشتريات والمخزن وتقاريرها.'
  },
  auditor: {
    n: 'مراجع (عرض فقط)',
    p: [
      'dash', 'customers_view', 'suppliers_view', 'inventory_view',
      'journal', 'ledger', 'accounts',
      'reports', 'reports_sales', 'reports_purchases', 'reports_inventory', 'reports_cash', 'reports_financial',
      'log'
    ],
    d: 'عرض جميع التقارير والدفاتر وسجل الرقابة دون صلاحية تعديل أو إضافة.'
  }
};

export const EV = {
  sale: { i: 'fa-solid fa-palette', t: 'فاتورة مبيعات دهانات', d: 'بيع دهانات وخامات لعميل (نقداً أو بنك أو آجل)', p: 'add_sale', items: 1, pf: 'INV-S' },
  purchase: { i: 'fa-solid fa-boxes-stacked', t: 'فاتورة شراء دهانات / خامات', d: 'شراء بضاعة أو خامات من مورد وتوريدها للمخزن', p: 'add_purchase', items: 1, pf: 'INV-P' },
  sale_return: { i: 'fa-solid fa-arrow-rotate-left', t: 'مرتجع مبيعات', d: 'إرجاع عبوات أو دهانات من عميل وإعادتها للمخزون', p: 'sale_return', items: 1, pf: 'SR' },
  purchase_return: { i: 'fa-solid fa-rotate-left', t: 'مرتجع مشتريات', d: 'إرجاع بضاعة أو عبوات للمورد وخصمها من المخزون', p: 'purchase_return', items: 1, pf: 'PR' },
  expense: { i: 'fa-solid fa-file-invoice-dollar', t: 'مصروف تشغيلي / إداري', d: 'إيجار، كهرباء، نقل وشحن، دعاية، مصروفات عمومية...', p: 'add_other', pf: 'EXP' },
  payroll: { i: 'fa-solid fa-money-check-dollar', t: 'صرف / استحقاق مرتبات', d: 'احتساب الرواتب والحوافز والخصومات وصافي المستحق', p: 'payroll', pf: 'PAYR' },
  collect: { i: 'fa-solid fa-hand-holding-dollar', t: 'سند قبض / تحصيل من عميل', d: 'تحصيل دفعة نقدية أو بنكية من عميل', p: 'collect', pf: 'RCV' },
  pay_supplier: { i: 'fa-solid fa-money-bill-transfer', t: 'سند صرف / سداد لمورد', d: 'دفع مبلغ مستحق لمورد أو مصروف مستحق', p: 'pay_supplier', pf: 'PAY' },
  bank_transfer: { i: 'fa-solid fa-building-columns', t: 'إيداع / سحب بنكي', d: 'تحويل نقدية بين الخزنة والبنك', p: 'add_other', pf: 'BNK' },
  capital: { i: 'fa-solid fa-scale-balanced', t: 'رأس المال', d: 'مبلغ استثماري وضعه المالك في الشركة', p: 'add_other', pf: 'CAP' },
  withdraw: { i: 'fa-solid fa-user-minus', t: 'مسحوبات المالك', d: 'مبلغ سحبه المالك لاستخدامه الشخصي', p: 'add_other', pf: 'DRW' },
  loan_in: { i: 'fa-solid fa-arrow-down-to-line', t: 'استلام قرض', d: 'الحصول على تمويل أو قرض بنكي', p: 'add_other', pf: 'LNI' },
  loan_out: { i: 'fa-solid fa-arrow-up-from-line', t: 'سداد قرض', d: 'دفع قسط من قرض', p: 'add_other', pf: 'LNO' },
  fixed_asset: { i: 'fa-solid fa-industry', t: 'شراء أصل ثابت', d: 'ماكينة تلوين، هزاز، معدات، أثاث...', p: 'add_other', pf: 'FA' },
  depreciation: { i: 'fa-solid fa-chart-line', t: 'إهلاك الأصول', d: 'قسط الإهلاك الدوري للأصول الثابتة', p: 'add_other', pf: 'DEP' },
  shortage: { i: 'fa-solid fa-triangle-exclamation', t: 'تسوية جرد / تالف وعجز', d: 'معالجة عبوات تالفة أو منتهية أو فروق جرد مخزني', p: 'inventory_manage', pf: 'ADJ' },
  manual: { i: 'fa-solid fa-book-journal-whills', t: 'قيد يومية يدوي', d: 'للمحاسبين: قيد مزدوج بحسابات يحددها المستخدم', p: 'manual', pf: 'JV' }
};

export const GROUPS = [
  ['العمليات المالية والخزينة', ['expense', 'collect', 'pay_supplier', 'bank_transfer']],
  ['رأس المال والتمويل والأصول الثابتة', ['capital', 'withdraw', 'loan_in', 'loan_out', 'fixed_asset', 'depreciation']],
  ['القيود والتسويات المحاسبية', ['manual']]
];

export const CF = {
  sale: ['op', 'متحصلات من مبيعات الدهانات'],
  purchase: ['op', 'مدفوعات لشراء دهانات وخامات'],
  sale_return: ['op', 'مدفوعات مردودات مبيعات'],
  purchase_return: ['op', 'متحصلات مردودات مشتريات'],
  expense: ['op', 'مدفوعات مصروفات تشغيل'],
  payroll: ['op', 'مدفوعات رواتب وأجور'],
  collect: ['op', 'متحصلات من العملاء'],
  pay_supplier: ['op', 'مدفوعات للموردين والمصروفات المستحقة'],
  manual: ['op', 'حركات نقدية أخرى (قيود يدوية)'],
  shortage: ['op', 'أخرى'],
  depreciation: ['op', 'أخرى'],
  fixed_asset: ['inv', 'مدفوعات لشراء أصول ثابتة'],
  capital: ['fin', 'رأس المال المدفوع'],
  withdraw: ['fin', 'مسحوبات المالك'],
  loan_in: ['fin', 'قروض مستلمة'],
  loan_out: ['fin', 'سداد قروض']
};
