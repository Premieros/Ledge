# QA record — 2027-01-01

- **Unit tests:** 5/5 pass (base/size/crust/extras price, grouping by configuration, quantity/removal, delivery/tip totals, stage sequence).
- **Production build:** Vite passed, all local assets included.
- **Chrome desktop:** manually completed menu → product → size L → stuffed crust → basil + cheese → qty 2 → bag → EGP 20 tip → checkout → receipt (EGP 725) → tracking → manually advanced all stages to delivered. Paused tracking and resumed/reset.
- **Chrome narrow layout (390 × 844 CSS-pixel iframe in desktop Chrome):** independently configured L/mushroom/cheese crust/basil/cheese, checked EGP 340, cart 365, placed demo order, verified receipt (same total, extras listed), tested receipt action and tracking. Final layout adjustment retained visible product while selecting extras; verified price after selecting. This is a responsive viewport check, not a physical iPhone or mobile Chrome binary.
- **Safari:** not available in this environment; NOT verified. On a physical iPhone and Mac: repeat cart/checkout/receipt drag, verify sticky/fixed bars, 3D lid, safe-area, and reduced-motion setting. No claim of Safari compatibility testing.
- **Reduced motion:** CSS media-query implementation included (static end states and minimal transition); OS-level reduced-motion mode not exercised in available browser.
- **Limitations:** Entire flow is memory-only; refresh clears order. No external API calls. No real payment or driver. All test charges and addresses are fictional. Exact source motion curves cannot be recovered from rendered video samples.
