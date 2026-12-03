// Copy to config.js to override these local/demo defaults.
export const DEFAULT_ADMIN = Object.freeze({
  username: 'admin',
  name: 'System Admin',
  password: 'ChangeMe123!'
});

export const APP_SECURITY = Object.freeze({
  saltPrefix: 'app_prefix_',
  saltSuffix: '_app_suffix',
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
