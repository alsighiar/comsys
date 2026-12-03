# Paints Accounting | نظام محاسبة شركة دهانات

نظام محاسبي عربي لإدارة المبيعات والمشتريات والمخزون والقيود والتقارير.

## Local setup / التشغيل المحلي

1. The app works without `js/config.js`: it falls back to the safe values in `js/config.example.js`. To customize local defaults, copy that file to `js/config.js` and edit `DEFAULT_ADMIN`, `APP_SECURITY`, `STORAGE_KEYS`, and `DEFAULT_COMPANY`.
2. Serve the folder using a static server that supports native ES modules (for example, VS Code Live Server). Do not open the page with `file://`; browsers restrict module loading from file URLs.
3. Styles and modules use `./` relative paths, so the app also works under a GitHub Pages project sub-path.

## GitHub Pages / النشر

1. Push the static files to the publishing branch or folder, then enable **Settings → Pages**.
2. `js/config.js` is intentionally excluded from Git. If it is absent from the published files, the app uses `js/config.example.js`; include a customized `config.js` only with demo-only values.
3. **Security:** every credential shipped to a browser is publicly readable. GitHub Pages cannot keep a browser-side password secret. Use demo accounts only; real authentication, authorization, and financial data require a trusted backend.
4. Data is stored in this browser's `localStorage` under `paints_accounting_v2`; it is not synchronized or server-backed. Export backups regularly.

## Project structure / بنية المشروع

- `css/`: theme tokens, responsive layout, components, and print rules.
- `js/constants.js`: chart of accounts, roles, operations, and report mappings.
- `js/utils.js`, `store.js`, `accounting.js`, `auth.js`, `views.js`: focused native modules.
- `js/app.js`: delegated event bindings, routing, and bootstrap.
- `js/config.example.js`: safe committed template. `js/config.js` is local-only and ignored.
