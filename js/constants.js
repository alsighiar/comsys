
export const KEY='paints_accounting_v2';
export const CASH=['1000','1010'];
export const ACC=[
['1000','النقدية بالخزنة','asset'],['1010','البنك','asset'],['1100','العملاء (مقاولون / معارض / أفراد)','asset'],['1200','مخزون الدهانات والخامات','asset'],['1300','مصروفات مدفوعة مقدماً','asset'],['1400','ضريبة القيمة المضافة - مدخلات (على المشتريات)','asset'],['1500','الأصول الثابتة (ماكينات تلوين ومعدات وأثاث)','asset'],['1510','مجمع إهلاك الأصول الثابتة','asset','cr'],
['2000','الموردون (ذمم دائنة)','liability'],['2100','ضريبة القيمة المضافة - مخرجات (على المبيعات)','liability'],['2200','مصروفات مستحقة','liability'],['2300','قروض','liability'],
['3000','رأس المال','equity'],['3100','مسحوبات المالك (جاري)','equity','dr'],['3200','أرباح محتجزة','equity'],
['4000','إيرادات مبيعات الدهانات','revenue'],['4100','مردودات ومسموحات المبيعات','revenue','dr'],['4200','إيرادات أخرى','revenue'],
['5000','تكلفة الدهانات والمواد المباعة','expense'],['5100','الرواتب والأجور','expense'],['5200','إيجار المعرض والمخزن','expense'],['5300','كهرباء ومياه وغاز','expense'],['5400','مصروفات عمومية وإدارية','expense'],['5500','مصروف الإهلاك','expense'],['5600','تالف وعجز مخزون دهانات','expense'],['5700','مصروفات تسويق ودعاية','expense'],['5800','عمولات وفوائد بنكية','expense']
].map(a=>({c:a[0],n:a[1],t:a[2],s:a[3]||(['asset','expense'].includes(a[2])?'dr':'cr')}));
export const TYPES={asset:'أصول',liability:'التزامات',equity:'حقوق ملكية',revenue:'إيرادات',expense:'مصروفات'};

export const ROLES={
 admin:{n:'مدير النظام',p:['*'],d:'كل الصلاحيات: المستخدمون، الإعدادات، النسخ الاحتياطي، وكل العمليات والتقارير.'},
 accountant:{n:'محاسب',p:['dash','add_sale','add_purchase','add_other','manual','journal','ledger','reports','reverse','accounts'],d:'تسجيل كل العمليات والقيود، إلغاء القيود (بقيد عكسي)، كل التقارير، دليل الحسابات.'},
 cashier:{n:'مبيعات / معرض',p:['add_sale'],d:'تسجيل فواتير بيع الدهانات فقط.'},
 purchaser:{n:'مسؤول مشتريات / مخزن',p:['add_purchase','journal'],d:'تسجيل فواتير شراء الخامات والدهانات والمردودات والتالف + مشاهدة دفتر اليومية.'},
 auditor:{n:'مراجع (عرض فقط)',p:['dash','journal','ledger','reports','log'],d:'مشاهدة كل التقارير وسجل الرقابة دون أي تعديل.'}
};
export const EV={
 sale:{i:'fa-solid fa-palette',t:'فاتورة بيع دهانات',d:'بيع دهانات وخامات لعميل (نقداً أو بنك أو آجل)',p:'add_sale',items:1,pf:'INV-S'},
 purchase:{i:'fa-solid fa-boxes-stacked',t:'فاتورة شراء دهانات / خامات',d:'شراء بضاعة أو خامات من مورد',p:'add_purchase',items:1,pf:'INV-P'},
 sale_return:{i:'fa-solid fa-arrow-rotate-left',t:'مردودات مبيعات',d:'عميل أرجع عبوات أو دهانات مباعة',p:'add_other',pf:'SR'},
 purchase_return:{i:'fa-solid fa-rotate-left',t:'مردودات مشتريات',d:'إرجاع بضاعة أو عبوات للمورد',p:'add_purchase',pf:'PR'},
 expense:{i:'fa-solid fa-file-invoice-dollar',t:'مصروف',d:'رواتب، إيجار، كهرباء، نقل، دعاية...',p:'add_other',pf:'EXP'},
 collect:{i:'fa-solid fa-hand-holding-dollar',t:'تحصيل من عميل',d:'عميل سدّد جزءاً أو كل مديونيته',p:'add_other',pf:'RCV'},
 pay_supplier:{i:'fa-solid fa-money-bill-transfer',t:'سداد لمورد / مصروف مستحق',d:'دفع مبلغ مستحق علينا',p:'add_other',pf:'PAY'},
 bank_transfer:{i:'fa-solid fa-building-columns',t:'إيداع / سحب بنكي',d:'نقل نقدية بين الخزنة والبنك',p:'add_other',pf:'BNK'},
 capital:{i:'fa-solid fa-scale-balanced',t:'رأس المال',d:'مبلغ وضعه المالك في الشركة',p:'add_other',pf:'CAP'},
 withdraw:{i:'fa-solid fa-user-minus',t:'مسحوبات المالك',d:'مبلغ سحبه المالك لاستخدامه الشخصي',p:'add_other',pf:'DRW'},
 loan_in:{i:'fa-solid fa-arrow-down-to-line',t:'استلام قرض',d:'الحصول على قرض من بنك أو جهة تمويل',p:'add_other',pf:'LNI'},
 loan_out:{i:'fa-solid fa-arrow-up-from-line',t:'سداد قرض',d:'دفع قسط من قرض',p:'add_other',pf:'LNO'},
 fixed_asset:{i:'fa-solid fa-industry',t:'شراء أصل ثابت',d:'ماكينة تلوين، هزاز، معدات، أثاث...',p:'add_other',pf:'FA'},
 depreciation:{i:'fa-solid fa-chart-line',t:'إهلاك الأصول',d:'قسط الإهلاك الدوري للأصول الثابتة',p:'add_other',pf:'DEP'},
 shortage:{i:'fa-solid fa-triangle-exclamation',t:'تالف / عجز مخزون',d:'عبوات تالفة أو منتهية أو فاقد مخزني',p:'add_purchase',pf:'ADJ'},
 manual:{i:'fa-solid fa-book-journal-whills',t:'قيد يومية يدوي',d:'للمحاسبين: قيد بحسابات يحددها المستخدم',p:'manual',pf:'JV'}
};
export const GROUPS=[
 ['المبيعات والمشتريات',['sale','purchase','sale_return','purchase_return']],
 ['المصروفات والمدفوعات',['expense','collect','pay_supplier','bank_transfer']],
 ['رأس المال والتمويل والأصول',['capital','withdraw','loan_in','loan_out','fixed_asset','depreciation']],
 ['تسويات وأخرى',['shortage','manual']]
];
export const CF={
 sale:['op','متحصلات من مبيعات الدهانات'],
 purchase:['op','مدفوعات لشراء دهانات وخامات'],
 sale_return:['op','مدفوعات مردودات مبيعات'],
 purchase_return:['op','متحصلات مردودات مشتريات'],
 expense:['op','مدفوعات مصروفات تشغيل'],
 collect:['op','متحصلات من العملاء'],
 pay_supplier:['op','مدفوعات للموردين والمصروفات المستحقة'],
 manual:['op','حركات نقدية أخرى (قيود يدوية)'],
 shortage:['op','أخرى'],
 depreciation:['op','أخرى'],
 fixed_asset:['inv','مدفوعات لشراء أصول ثابتة'],
 capital:['fin','رأس المال المدفوع'],
 withdraw:['fin','مسحوبات المالك'],
 loan_in:['fin','قروض مستلمة'],
 loan_out:['fin','سداد قروض']
};

/* ========== البيانات ========== */
