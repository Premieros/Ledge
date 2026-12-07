# Ledge ERP • Phase 1 (isolated)

This adds an operational backend for the existing Ledge product, not a replacement UI. It has not been applied to the hosted Ledge or Premier databases. Start in a disposable PostgreSQL 17 project that already has the Ledge kitchen/account schema. Never run the synthetic fixture in an operational account.

## Tested flow

1. An authenticated representative sells the assigned vehicle's released inventory to a customer of that branch. The API takes a branch-scoped membership from the existing account identity; browser-provided actor IDs cannot confer permissions. The invoice uses the published branch/channel/unit price with an immutable line snapshot. Cartons convert to boxes for stock; a carton price is not derived from the box price. Stock allocation consumes the earliest eligible expiry first. The entire invoice rolls back if any line cannot be supplied.
2. A cash collection credits a named invoice, reduces outstanding debt and represents money held by the responsible representative. It does not put money in the branch till.
3. A different authorized cashier or manager records the representative's remittance. It increases recorded treasury inflows and reduces the cash held by the representative without posting another sale or collection.
4. The branch report separates sales, collections and remittances for a selected period from current receivables. Stock transfers are not sales. Daily reporting uses Africa/Cairo.

The API supports a stable operation UUID per action; a repeated matching request replays the stored result without a second posting. Reusing the key for different content is rejected. Branch operations serialize to prevent simultaneous oversell or duplicate financial posting. The database schema is private, tables use RLS, and the runtime role has no direct table access. Its permitted calls bind their actor to the existing server-side session. SQL functions accepting actor IDs must never be exposed through Supabase's public Data API.

## Isolated integration, not a release

The preview worker keeps the ERP route off unless `LEDGE_ERP_ENABLED=1`. In a disposable instance, prepare the earlier Ledge migrations, then apply `erp/001_core.sql`, `erp/002_workspace.sql`, `erp/003_warehouse.sql`, `erp/004_transfers.sql`, `erp/005_reporting_access.sql`, `erp/005_sales_reports.sql`, `erp/006_stock_reports.sql` `erp/007_finance.sql`, `erp/008_branch_discount.sql`, and `erp/009_opening_approval.sql` in order; `worker/verify-erp.mjs` provisions only synthetic accounts and runs the sample flow using the normal login/HTTP routes. Do not enable the ERP route on the current Cloudflare deployment. GitHub Pages remains an Excel-based, browser-local preview.

## Before real use

- Add production user provisioning and controlled opening balances. Excel imports should land in a reconciliation preview before any posting.
- Add factory batch output, shortage disposition, full quarantine workflow, and stock adjustments with reconciliation before using live inventory.
- Add invoice reversals, returns, non-cash settlement, treasury outflows and daily close; build the general ledger, reconciliation, reporting and backup/recovery. No tax invoices or statutory accounting are claimed by this pilot.

## Local workspace and opening review

Apply `erp/002_workspace.sql` **after** `001_core.sql` in the disposable database. With the existing Ledge accounts and the dedicated ERP flag enabled, open `/erp/` on the isolated Worker. The sales screen uses the existing Ledge product-card and ticket styles, reads the authorized branch/vehicle catalog, and posts through the same authenticated server that handles collections and remittances. The public GitHub Pages build remains unchanged and does not gain a public write endpoint.

For opening warehouse or vehicle stock, the manager can use `/erp/opening-template.csv`: exact existing vehicle label, SKU, lot code, expiry (ISO date) and physical quantity in boxes. Upload a plain UTF-8 CSV, or paste the same five columns as TSV. The preview checks branch ownership, product, lot identity, expiry, duplicates and existing stock. It writes nothing. See the approval workflow below for physical stock posting. The uploaded branch Excel worksheets give useful book and physical totals but not a reliable per-vehicle lot-and-expiry opening file; never invent lot fields or load that data into this test.

## Warehouse and vehicle stock

For the pilot, each branch has one warehouse. The previous direct, free-text receipt is superseded by the linked transfer below. Loading moves whole boxes in one transaction from warehouse stock to an assigned branch vehicle. A vehicle return moves boxes back to the warehouse, including expired or held lots for reconciliation; such lots cannot be loaded again or sold. Each movement has a per-lot audit record and never posts sales, debt or cash. The vehicle can sell loaded stock under the usual expiry rules. The screen lists current warehouse stock by lot and the last 30 movements. No operational workbook was imported.

## Factory dispatch and branch transfers

Each factory is provisioned as a `factory` branch with its own controlled warehouse balance. Dispatch deducts the source balance and creates an outstanding transfer to another warehouse. Only a manager of the destination can receive it. Partial receipts add only the physical count to the destination; the balance stays in transit until actually received, and excess or duplicate receipts cannot credit stock. There is no shortage write-off action yet. Receipt of a held or expired lot records the physical count, but loading and selling remain blocked. Transfers do not post sales, customer debt or cash. Existing public pages and production data are unchanged.

## Management: sales, warehouses and finance

The same private `/erp/` workspace has three management sections, separate from posting screens. A manager sees only assigned branches; explicitly provisioned `report_admin` accounts can read all locations, but receive no inventory, sales or expense posting rights from that grant. No accounts are granted access by the migration. The sales section excludes factories and shows branch/representative/day invoice totals alongside (not combined with) customer collections. The stock section includes factory and outlet warehouse balances as of today, latest wholesale box prices or carton equivalents, unpriced and blocked quantities, selected-period movement, and actual load and return by vehicle and home warehouse. Selecting a previous period filters movements, not today's balances.

Finance distinguishes customer collections from cash physically remitted to a branch treasury. Managers can record a cash expense against a **provisioned, active branch expense account**, within recorded funds and with an audit note. The finance dashboard, classification summaries and paginated account statement provide drilldown. Recorded funds as of the report end exclude unposted opening balances; no statutory accounting or opening balances are created. Production account names, actual amounts, business authorizations, and opening balances must be provisioned separately.

## Branch sales discount

A branch manager can change the maximum from **Branch settings** without changing any other branch or old invoices. The default is zero. Sales take an optional invoice-level rate, with up to two decimal places; the private database transaction validates the current branch limit even if a stale page submits a larger value. It stores gross, discount and net, rounding in cents once. Debt, collections and sales reports use the net amount. The independent visual preview uses synthetic browser-only data and cannot access operational APIs.

## Controlled inventory openings

Use the CSV/TSV template with `@WAREHOUSE` or the branch vehicle's exact label plus SKU, matching registered released lot, expiry, and counted boxes. New/unregistered lots can appear in a non-writing preview but must be registered through the product/quality master before submission. Do not invent missing catalog packaging or lot details. Preview, staging and approval are separate: staging leaves balances unchanged; a different active manager of the same branch reviews and approves the exact rows. The branch stock lock covers approval, rechecks, audit records and both warehouse/vehicle posting. Multiple non-overlapping batches may be reviewed before the first operational sale or warehouse movement. Once operations start, reconcile with a stock adjustment rather than entering a backdoor opening. The pilot has no adjustment workflow yet. No overlapping physical balances, additional receipt or second financial transaction are created. Warehouse reports show openings as distinct movements, not as van loading. This does not open cash or customer receivables.
