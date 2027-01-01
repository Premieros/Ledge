# Ledge Delivery · independent storefront prototype

Standalone customer ordering website + simulated merchant order queue. Only fictional restaurant "Charcoal Kitchen" and synthetic transactions. No changes to existing Ledge pages.

## Preview
Open `index.html` directly in a browser, or from repository root run `python3 -m http.server 8000` and visit `http://localhost:8000/delivery-demo/`. Fully self-contained: CSS, JavaScript, original demo imagery and Cairo OFL fonts embedded. Arabic RTL and English, responsive layout, reduced-motion support.

## Working interactions
- Menu search and categories; required-size selection, priced add-ons, quantities, distinct cart variants and live totals.
- Synthetic pickup/delivery and zone pricing; choice of simulated payment method only, no payment fields.
- Demo order reference / receipt and status timeline; same-session merchant queue with click-to-advance status.
- Reload clears the entire demo session. No database, backend, external assets, customer data, real orders, payment or production ETA. Merchant view is **not** an authenticated dashboard, and the site is not an installable PWA yet.

## Verification
Manual real-browser checks on the standalone preview: Arabic initial storefront and product modal; required option blocks add; triple +45 EGP, cheddar +15 EGP, qty 2 = 410 EGP; pickup checkout and receipt D-0001 confirmed with same total; merchant queue confirms the order and advances to Preparing; English switch. Desktop visual inspection completed.

Additional Playwright test scenarios in `browser-test.cjs` cover desktop and 390px mobile. The local automated browser could not launch because the Chromium executable is unavailable in this environment; **do not mark the automation or mobile checks as passed**. To run locally with Playwright and Chromium installed, run `node delivery-demo/browser-test.cjs delivery-demo/index.html` (see script).

Original generated burger photograph and inline original SVG illustrations; Cairo licensed under the SIL Open Font License, included in HTML. This independent prototype is not a copy of any paid vendor template. No release or deployment is requested by this change.
