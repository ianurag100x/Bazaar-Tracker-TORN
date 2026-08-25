# Bazaar Flip Tracker

A web app for tracking a bazaar-flipping business in-game: import purchase/sale logs, add trades manually, and see statistically how the flipping is actually performing.

Built with React + TypeScript + Vite + Tailwind CSS v4 on the frontend, Recharts for the charts, and a small Node/Express backend that stores everything in **real CSV files on disk** (`server/data/transactions.csv` and `server/data/settings.csv`). Data survives restarts of the browser, the dev server, or your machine — it's not tied to browser storage.

## Architecture

```
├── src/            React frontend (Vite)
└── server/          Express API + CSV file storage
    └── data/         transactions.csv, settings.csv — created automatically on first run
```

The frontend talks to the backend over `/api/*`. In dev, Vite proxies those requests to the Express server. In production, the Express server also serves the built frontend, so it's a single deployable process.

## Getting started

```bash
npm install        # installs both the frontend and the server (npm workspaces)
npm run dev         # runs Vite (frontend) and the API server together
```

Open the printed local URL (usually `http://localhost:5173`). The API runs on `http://localhost:3001`.

Your data is written to `server/data/transactions.csv` and `server/data/settings.csv` — open them directly in Excel/Sheets any time, or use the download links in the Settings tab.

## Building for production

```bash
npm run build   # builds the frontend into dist/
npm start        # builds, then runs the Express server serving both the API and the built frontend
```

By default the server listens on port `3001` (override with the `PORT` environment variable).

## Deploying

This now requires a small persistent Node process with a writable filesystem (not a pure static host):

- **A VPS / home server**: `npm install && npm start`, keep it alive with `pm2` or a systemd service.
- **Railway / Render / Fly.io**: point the service at this repo, build command `npm run build`, start command `npm start`. Attach a persistent volume mounted at `server/data` so the CSVs survive redeploys.
- **Docker**: build an image that runs `npm start`; mount a volume at `/app/server/data`.

If you just want to run it on your own machine, `npm run dev` (for iterating) or `npm start` (for a stable local instance) is all you need — no external hosting required.

## Features

- **Log import** — paste raw log text and it auto-parses common phrasings, including a dedicated parser for Torn-style trade logs (`You bought 3x Xanax on Mancua's bazaar at $810,999 each for a total of $2,432,997`, `You sold 11x Card Skimmer on the item market to Rigger69 at $5,786 each for a total of $61,736 after $1,910 in fees`, etc). If your format doesn't match, switch to CSV/column mode and map the fields yourself. Every import shows an editable preview before committing.
- **Manual entry** — add a single buy or sell with item, quantity, price (per-unit or total), trader name, and timestamp.
- **FIFO flip matching** — buys and sells are matched oldest-first per item to compute realized profit on each flip, net of any sell tax/fees.
- **Dashboard** — realized P&L, ROI, win rate, cumulative profit over time, top items by profit, per-item performance table, best/worst flip, and an auto-generated "notable insights" summary.
- **Transactions** — grouped by item, with each transaction showing the counterparty (buyer/seller) it involved. Filterable by item/trader name, type, and a minimum transaction value slider; sortable and paginated.
- **Inventory** — open positions (stock bought but not yet sold, at cost) and unmatched sells (sales with no recorded purchase, flagged for review).
- **Settings** — configurable sell tax/fee rate, CSV/JSON backup export and import, and a full data wipe.

## Notes on log parsing

There's no universal bazaar log format across games, so the importer supports two paths:

1. **Auto-detect** tries a handful of known phrasings, including the Torn City trade-log format shown above.
2. **CSV/column mode** lets you paste any comma or tab-separated export and manually map which column is item/type/qty/price/counterparty — this works with basically any structured log/export.

Parsing strategies live in `src/lib/parser.ts` if you want to add a new pattern for a different log format.
