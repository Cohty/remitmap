# RemitMap

Calm comparison of stored remittance transfer costs and World Bank remittance flows.

Live site: [https://remitmap.com](https://remitmap.com)

## Cloudflare Pages

- Build command: `npm run build`
- Output directory: `dist`

`npm run build` refreshes World Bank and ECB data when the network is available, then writes a static Astro site to `dist/`. If CI is offline, the committed JSON in `src/data/` is reused after validation.

## Local development

```bash
npm install
npm run refresh-data
npm run dev
```

## Data

- `data.js` remains the editable source for mobile operators and stored provider figures.
- `scripts/refresh-data.mjs` fetches World Bank balance-of-payments totals and ECB FX rates, then writes typed JSON.
- Provider fees are modeled historical estimates for a $200 transfer, not direct World Bank RPW quotes. Other amounts are modeled from those stored figures.
- Ranked prices are shown only for United States origin corridors with a dedicated stored provider table. Other corridors hide ranked prices.
- Each currency shows its own FX source and date. ECB rates come from Frankfurter. Other currencies use ExchangeRate-API.

## Dependency audit

`npm audit` previously reported `css-what`, `domutils`, and `svgo` findings through Astro. The suggested npm fix was a breaking downgrade to Astro 5.15.9, which was not applied. Non-breaking overrides now pin `css-what@8.1.0` and `domutils@4.1.2`. After that change, `npm audit` reports 0 vulnerabilities.

## Pages

- `/` interactive comparison, country search, Flat map and 3D globe, leaderboard
- `/send/us-to-india` and the other corridor pages
- `/corridors` directory
- `/methodology` total cost formula, source dates, and affiliate disclosure policy
