# Doughline — independent pizza ordering prototype

A mobile-first React/Vite prototype for demonstrating a complete, fictional food delivery flow. It is an original design, not a copy of the reference app and does not use its code, name, screenshots or assets in the application. No backend, payments, personal data, live map, or real ordering. All amounts are example EGP values. State resets on refresh.

## Run
```sh
npm ci
npm run dev
npm test
npm run build
npm run preview
```

For static deployment, serve the generated `dist/` folder over HTTP. Do not open the ES modules via file://. Requires modern browsers. The merchant dashboard remains a separate concept in Ledge draft #18; this prototype is customer-side only. Arabic with Cairo/RTL and English switch, mock locations Cairo/Alexandria. The header and checkout label all prices, orders and tracking as fictional; no ETA is implied.

## Architecture
- `src/main.jsx`: menu, configuration, bag, checkout, receipt, tracking, state and focus management.
- `src/model.js`: mock menu, prices, cart identity and totals, stages. Change this to integrate a backend in a later project.
- `src/styles.css`: responsive layout, original design tokens, timeline keyframes and reduced motion.
- `public/assets/`: four original generated pizza photographs (WebP).
- `tests/model.test.mjs`: deterministic pricing/cart/stage unit tests.
- `docs/design-tokens.json`: editable visual/spacing tokens.
- `docs/motion.csv`: original animation duration and easing.
- `docs/analysis-ar.md`: source observations and limitations, implementation mapping.

Source reference screenshots and clips are delivered separately as documentation, never included in the deployed app.

## Standalone artifact
After `npm run build`, run `python3 scripts/package-standalone.py` to create `dist/Doughline_Delivery_AR_EN.html`. It embeds the generated images, compiled UI, Cairo fonts and third-party notices; it needs no external assets or server, and its Content Security Policy blocks network access. The built HTML is not a production or installable application.

## Independent verification (Arabic/English edition)
Exact original #19 source head `24c2a142f63d82577574eae99e296b5ba0f6a373` independently built and tested. The bilingual derivative preserved its model, assets, lockfile and animation implementation, and adds persistent simulation disclosure. See `docs/review-ar-en.md` for verified checks and limitations.
