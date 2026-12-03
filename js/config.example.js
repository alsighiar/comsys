// Default system configuration (safe fallback when js/config.js is absent).
export const DEFAULT_ADMIN = Object.freeze({
  username: 'admin',
  name: 'مدير النظام',
  password: 'ChangeMe123!'
});

export const APP_SECURITY = Object.freeze({
  saltPrefix: 'paints_erp_sec_',
  saltSuffix: '_v3_key',
  maxLoginAttempts: 5,
  lockoutDurationMs: 60000,
  idleTimeoutMs: 1800000
});

export const STORAGE_KEYS = Object.freeze({
  dbKey: 'paints_accounting_v2',
  lockKey: 'paints_lock'
});

export const DEFAULT_COMPANY = Object.freeze({
  store: 'شركة دهانات',
  vat: 14,
  cur: 'جنيه مصري',
  costPct: 0
});
