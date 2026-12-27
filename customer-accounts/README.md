# Ledge — customer accounts
Arabic RTL customer accounts workspace inspired by the supplied 15-tab invoice workbook. Independent route/app; preserves the existing Ledge workspace and ERP branch. No customer or invoice data, workbook files, credentials or production database changes are included.

Run `python3 -m http.server 8000` from repository root; open `http://localhost:8000/customer-accounts/`. Tests: `node --test customer-accounts/model.test.mjs`. Build isolated static Worker: `node customer-accounts/build-worker.mjs /tmp/ledge-customer-worker.mjs`.

- Customers, catalog/barcodes, A4 invoices (save separate from print), recall/edit/void with historic versions and linked-record protection, receipts, cheque lifecycle, returns, customer statements, aging, alerts, consolidated movements, dashboard and CSV/JSON backup.
- Excel XLSX/XLSM reader: local ZIP/XML/cached-cell values, no macros or external dependencies, no formula execution. The import preview reconciles archive totals and avoids duplicating calculated movements. Incomplete product rows are listed as warnings; inconsistent data, unsupported historical adjustments and mismatches block import. Imported invoice line rounding is cumulative to preserve original document totals.
- Cheque receipt is a non-financial tracking entry; clearing reduces receivables; a bounce after clearing restores receivables exactly once. This matches the supplied workbook, not PremierOS instrument-at-receipt policy.
- Browser local storage; same-origin Web Locks serialize writes, revision conflicts refuse stale operations. The preview does not have user accounts, a central database, audit identity, multi-device sync or automated backups. Use synthetic data or import a copy, retain original workbook, and download backups. This is not an approved multi-user accounting ledger.
- Cloud Worker serves code only, blocks all POST/upload requests, and sends a no-connect CSP. Actual workbook is imported by browser only and never added to Git or hosted.

## Premier workspace visual parity
Uses the PremierOS copper/neutral palette, Cairo typography (OFL font resources from Ledge ERP branch), 56px fixed header, 224px/64px floating sidebar, grouped navigation and compact tables. The Ledge name is retained; accounting model and workbook import contracts remain unchanged. Browser tests check frame dimensions, navigation collapse, mobile menu, import and invoice behavior.

## Workbook updates and organization settings
Re-import a newer workbook through the import/update screen: preview stable-key additions and master changes, preserve existing documents, refuse financial conflicts atomically, and never delete missing rows. Cheque state changes extend recorded history. Settings persist company/receipt identifiers, default tax/discount/due days and alert window without rewriting posted invoices. Aging route and report table use the canonical model, Latin digits, and Premier’s grouped navigation, actual logo mark, Clivo surfaces and Excel-like column filters. The preview remains browser-local, no customer data hosted.
