# Ledge centralized customer-account modules — staged plan (database last)

Purpose: preserve the current standalone customer-account workspace and its existing stored records. Deliver centrally owned business workflows in incremental, verified stages. The existing `work/ledge-erp-core` project and `main` are out of scope. No customer workbook data, secrets or external DB credentials belong in this public repository. At this phase the only runtime persistence remains the current browser localStorage key and Web Locks; no backend added.

## Central module boundaries
- `core` shared primitives, schema and configuration; `catalog` customer/product directory and bulk invoice inputs; `sales` invoice/return lifecycle.
- `collections` receipts and cheque state machine. Expansion: central allocation records, customer advances and documented reversals; no double posting, exact cents and source links.
- `ledger` one derived movement source used by statements, debt, aging and alerts. Expansion: opening balances, signed adjustments, aging reconciliation and credit policy; no overwrite of past financial periods.
- `local-store` versioned transaction/revision boundary. Production database/remote auth are last; do not claim browser-local roles provide secure multiuser authorization. `navigation` is a single registry of modules and routes.
- `invariants` validates the persisted data before commit and after read.
- Planned `treasury` bank/cash accounts, movements and reconciliation; `payment-plans` installments and collection promises; `reports` sale/collection/customer/product/representative/day; `administration` roles, audit, history and closing.

## Sequence and acceptance
1. Central extraction and a tested storage adapter, no historical data migration or behavior change. Existing workbook import/export, 14 routes, current model state and preview preserved. Verify actual tests, mobile and desktop.
2. Payments and finance: exact-cent multi-invoice allocation, unapplied credit, explicit reversals and immutable source; bank/cash registration and cheque settlement/return synchronized with one movement source. Data upgrades additive and validation before write, preserve old schema records and existing reconciliation. Never silently delete/rewrite history.
3. Credit policy, aging tied to all customer balance sources, explicit opening balance policy and documented adjustments, installments and promises. Reports compare statements/opening/adjustments/invoices and payments accurately.
4. Period-close history, role/approval contract and actor/audit model; do not claim local-only auth is secure. User-visible controls grouped in existing module navigation; filters, import/export/printing, A4 and accessibility remain. Add user/branch scoping as supported by the eventual central DB.
5. Central reports, drill-down and full dated Excel output. Recheck existing workbook roundtrip + backup restoration after each schema extension.
6. Only after all domain and UI gates, design central database, authentication/roles/branch isolation, backup and tested recovery, server-side idempotency, migration of existing local users using explicit export/import consent. No DB provisioning or migration before that phase and explicit target approval.

Each stage uses synthetic fixtures, no production customer data. Verify exact tested commit and existing preview deployment. No global preview replacement, no `main` merge by default. The browser-local mode cannot sync between devices or protect from local browser-data loss; maintain full snapshot export and explain when relevant. 
