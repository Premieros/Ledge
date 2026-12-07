# Ledge retail workspace

Independent implementation of the publicly observable Ledge demo workflows. No vendor source code, template assets, or live customer records are included.

Static app: serve the repository root with `python3 -m http.server 8000` and open `http://localhost:8000/#orders`. No package installation is needed. Run `node --test` for domain tests.

- Overview, register, orders, stock, purchasing, reports, and settings.
- Demo data persisted in this browser, with CSV and JSON export. The live switch simulates online orders locally.
- Cash/Card checkout, supplier sending and refunds record demo entries only. There is no payment gateway, delivery provider, supplier email, cloud database, accounts or multi-device synchronization. Do not rely on this app as the only copy of operational data.
- Product artwork uses Unicode icons or locally uploaded images. Charts, sample data and mobile layout are independent recreations, not exact copies.

## Restaurant workspace

The default data set is now a standalone restaurant demo, isolated from prior Ledge browser data. Use **Register**, **Floor**, and **Kitchen** to test table service. Floor shows venue areas, seat counts, and current ticket states. Register supports dine-in, takeaway and delivery, dish notes, held tickets, kitchen dispatch, and simulated cash/card checkout. Kitchen supports station filters and the New → Preparing → Ready → Served lifecycle. Historic stock, purchasing, and report views stay available with restaurant demo data.

No code or backend credentials from Premier, Adminium POS, or MrPettitt are included. The latter two were presentation references only. This app does not connect to Premier's database or copy operational data, implement live payments or printer drivers, or synchronize devices. Do not use the demo for live restaurant charges.

GitHub Pages deployment: under repository **Settings → Pages**, select **GitHub Actions** as the source. The Deploy Ledge workflow runs on main pushes, or use Run workflow after enabling Pages.

### Table transfer and split payments

Hold the latest changes, then use **Move table** to move a dine-in ticket to an available table. Sent items retain their kitchen identities, notes and preparation status. Use **Split** to record equal shares or a custom cash portion plus card remainder. Splits settle one order, reduce stock once, and appear in the receipt and the Collections by payment method report. Payment processors are not connected.

### Shifts, cash drawer and close reports

Open **Shifts** before entering a payment at Register. Enter opening cash and cashier name; record cash in/out with a reason. X is an interim report. Close with the counted cash and a variance note when needed; the final Z report is saved as a snapshot and can be printed/exported. Sales and refunds go into the shift in which they are recorded, without recalculating a closed shift. The online simulation does not represent cash drawer activity. These are browser-local demonstration records, not audited production accounts.

### Daily close

**Day close** collects only saved shift snapshots by their opening date (Africa/Cairo). It blocks final closure until all shifts for the selected day are closed. Cash and card, refunds, counted and expected cash, and cash variance are grouped by currency. Drawer totals shown are sums across shifts, not one physical end-of-day drawer balance. The final daily snapshot is immutable through the app and has printable and CSV versions. A finalized day cannot accept a new shift. This remains a browser-local demo.

### Raw materials and recipes

**Materials** maintains balances and last published purchase prices. **Recipes** sets base quantity per serving. Sales check both existing product stock and recipe material availability, then persist ingredient snapshots. Returns restore recorded ingredient quantities at the original cost, never at the latest price. **Consumption** reports only recorded sale/return movements for the selected Cairo calendar dates and separates currencies; historical sample tickets without a snapshot are not silently estimated. Raw-material quantities are integers (grams, millilitres, pieces); costs use integer cents and price-per-kg/litre/piece. Browser-local demo only.

### Language and inventory policy

Settings → Appearance → Interface language switches between English and Arabic (right-to-left). Demo labels are localized; your own names and input values are not automatically translated. Settings → Sales and inventory → Allow sales when stock is depleted is off by default. Turning it on permits checkout below zero for both finished products and recipe ingredients; sales still record deductions and costs. Turning it off again blocks new sales with insufficient stock, while receipts and refunds can still reduce an existing shortage.

### Reservations and table merge

**Bookings** adds an in-house reservation list and walk-in waitlist. Table bookings reject overlapping time slots and seats above capacity. Seating opens the existing shared POS ticket; settling the bill completes linked arrivals. Empty seats can be released before ordering. **Merge tables** combines saved dine-in bills only when their discounts and item notes are compatible and the destination has capacity. It preserves kitchen line identifiers and preparation state. No guest messages or external booking requests are sent.

### Remaining integration scope

This browser-local app implements selected function flows from the references, not a copy of either repository. Separate production work remains for multi-device/authenticated operations and roles, real payments and printer endpoints, advanced modifiers/coursing, and the remaining Premier back-office screens (multi-branch supply, permissions, and financial accounts). No existing Premier production deployment or database is part of this project.

### Register presentation and Cairo typography

The register layout uses independently built UI patterns from the Adminium POS reference: quick favorites, catalog tile pinning, card/compact density, and a persistent order ticket. Live operation counts are sourced from current demo tickets and the active drawer, not from the historical sales period. Changes animate only where values actually change, and all motion honors reduced-motion preferences. The locally served Arabic and Latin subsets of [Cairo](https://fonts.google.com/specimen/Cairo) are distributed with their [SIL Open Font License](fonts/OFL-Cairo.txt).

## Shared kitchen pilot (separate from the GitHub Pages demo)

The single-venue Node.js 24 pilot runs against the dedicated **Ledge** Supabase PostgreSQL project, not Premier. It shares **dispatch, kitchen progress, serving, and the manager audit view**, not payments, inventory, or printer integrations. The GitHub Pages demo remains browser-local. Neither browser-local nor SQLite pilot records are imported automatically.

1. Install the locked dependencies with `npm ci`. The migration in `supabase/migrations` creates a private `ledge_kitchen` schema, Row Level Security, and a dedicated `ledge_runtime` role. Do not run it against Premier or an unrelated project. Do not add this schema to the Data API.
2. Before deployment, enable LOGIN for `ledge_runtime` with a strong random password through a private administrative connection. Store the URL as the server-only secret `LEDGE_DATABASE_URL`, using the Ledge project's **direct or session-mode** [connection string](https://supabase.com/docs/guides/database/connecting-to-postgres), port 5432. Use `ledge_runtime` for a direct connection, or `ledge_runtime.azuulxhfpzptkvynhspp` for the session pooler. Do not use `postgres`, a service key, URL options, or unverified certificates. If the runtime needs a trusted certificate bundle, set `LEDGE_DB_CA_FILE` to its file path. Keep URLs and credentials out of browser assets, GitHub, and logs.
3. Keep a private account manifest outside the repository (array of objects with `login`, `label`, `role` and unique `password` of 12+ characters). Roles: `register`, `kitchen`, and `manager`. Run `node server/add-users.mjs < /path/to/private-accounts.json` with the same connection secret as the server.
4. Start with `npm start` and open `http://127.0.0.1:4174/`. Use separate browser profiles to dispatch as cashier, set preparing then ready as kitchen, and mark served as cashier. For an independent deployment, set `LEDGE_HTTPS=1` and `LEDGE_ORIGIN` to the exact HTTPS origin; use a trusted reverse proxy and avoid exposing the plain HTTP port. Hosting and operational backup schedules are not provisioned here.
5. For an offline developer demo only, explicitly set `LEDGE_LOCAL_SQLITE=1` on both commands above (optional `LEDGE_DB` path). With neither database setting, the server refuses to start rather than silently saving to a local file.

Run `npm test` for the default offline suite. CI also runs the same HTTP flow against a clean PostgreSQL 17 instance under the restricted runtime role. The board closes a kitchen ticket once all lines are served; that is **not financial settlement**.

### Independent Cloudflare pilot build

`npm run build:worker` creates the single-module artifact `dist/ledge-worker.mjs`. For the dedicated pilot Worker, use Node compatibility and bind a separate Hyperdrive configuration as `LEDGE_DB`. Point it only to the Ledge Supabase project using the restricted database login and disable Hyperdrive query caching so a newly sent order is visible across devices. Do not reuse a production Worker or pass a database password to the frontend.

To activate staff, store `LEDGE_SETUP` as a **Worker secret**, a JSON object with an expiration in epoch milliseconds and three independently generated random invitation secrets keyed by `manager`, `register`, and `kitchen`. Share each invitation privately as `/setup.html#role=<role>&invite=<token>`. After the staff member picks a password, that role’s invitation cannot change the existing account. Remove the setup secret after enrollment. Never commit or log either kind of secret.

The shared HTTPS preview uses the Ledge visual shell from the static demo. Cashier and manager can open the card-based catalog and table grid; the kitchen has station filtering and New, Preparing, and Ready lanes. Overview indicators count the active server tickets and quantities, not the browser demo. The browser may keep favorites and an unsent/retry draft locally; a submitted order or status change is always handled by the shared API. Financial and stock views stay in the separate browser demo until their server flows are ready.

### Distribution inside the existing Ledge preview

The worker home opens the original `/shared.html` workspace. Its manager overview shows branch sales, collections and current balances, and an independent transfers screen is available from the same navigation. Both are read-only views of data already available to the existing manager account. No functions, stored data, database schema, or role grants are modified by this screen update. The earlier experimental `/distribution/` remains at its direct URL but is no longer an alternate entry point in the workspace. No Premier credentials, data, or deployments are involved. This preview does not contain the uploaded branch workbook.

### ERP pilot (isolated, not deployed)

See [ERP phase 1](erp/README.md) for the branch-scoped distribution invoice, vehicle stock, cash receipt, treasury remittance and test/rollout limits. The public and hosted previews do not enable posting.

### ERP dashboard
On the dedicated ERP Worker (`LEDGE_ERP_ENABLED=1`), the root opens the authenticated workspace and defaults to one dashboard after sign-in. Sales, stock and finance show only authorized locations, share the same report date/location filters, and link to their full reports. Warehouse stock is a current snapshot; movements and loads use the selected period. Operations and branch settings are available from that workspace according to the user's role. The existing kitchen-pilot root does not change when ERP is disabled.
