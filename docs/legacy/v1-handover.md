# Bazaar Flip Tracker — Handover

_Last reviewed: 2026-11-28, at commit `7a60aea` ("cleanup csv files") on `main`._

## TL;DR

- **What it is:** a single-user web app for tracking a Torn City item-flipping business. You paste in trade logs or enter trades by hand. It matches buys to sells (FIFO, per item) and shows realized profit, ROI, win rate, open inventory, and a separate ledger for non-trading income.
- **Shape:** a React 19 + Vite SPA, plus a small Express 4 API in front of PostgreSQL. It ships as **one Node process** that serves both `/api/*` and the built SPA. It's meant to be deployed on **Railway** with a Railway Postgres service.
- **Where the logic lives:** almost all business logic runs **in the browser**: log parsing (`src/lib/parser.ts`), FIFO matching and stats (`src/lib/stats.ts`), and duplicate detection (`src/components/Import.tsx`). The server is a thin CRUD layer with no validation and no auth.
- **Current state:** storage was just moved from CSV files on disk to PostgreSQL (commit `b2fca2b`, 2026-08-25). Some UI text and the README still describe the old CSV storage. The original CSV data was committed to git and then removed from `HEAD`, so it is **still in git history** (see *Risks*).
- **Size:** about 3.7k lines across 40 tracked files. There are no tests and no CI. Lint is `oxlint`, configured by `npm run lint`.

---

## 1. System architecture

```mermaid
flowchart LR
  subgraph Browser["Browser — React SPA (src/)"]
    direction TB
    App["App.tsx<br/>tab shell + global state<br/>reload() fetches everything"]
    subgraph Tabs["components/"]
      Dash[Dashboard]
      Imp[Import]
      Man[ManualEntry]
      Tx[Transactions]
      Inv[Inventory]
      Inc[Income]
      Set[Settings]
    end
    subgraph Lib["lib/"]
      Parser["parser.ts<br/>Torn log regex + CSV mapping"]
      Stats["stats.ts<br/>FIFO flip matching + aggregates"]
      Client["db.ts<br/>typed fetch client for /api"]
    end
    App --> Tabs
    Imp --> Parser
    Dash & Tx & Inv & Set --> Stats
    Tabs --> Client
    App --> Client
  end

  subgraph Node["Node process (server/)"]
    direction TB
    Express["index.js — Express 4<br/>/api router + static dist/ + SPA fallback"]
    Store["dbStore.js<br/>SQL CRUD, CSV export, CSV→PG migration"]
    Pool["db.js<br/>pg Pool, withTransaction()"]
    Express --> Store --> Pool
  end

  PG[("PostgreSQL<br/>(Railway)<br/>transactions · income<br/>categories · settings")]

  Client -- "fetch /api/* (JSON)" --> Express
  Pool -- "DATABASE_URL" --> PG

  Dev["Dev only: Vite :5173<br/>proxies /api → :3001"] -.-> Express
```

### Runtime topology

| Mode | Processes | How requests flow |
|---|---|---|
| **Dev** (`npm run dev`) | `concurrently` runs Vite (`:5173`) and `node --watch server/index.js` (`:3001`) | Browser → Vite. Vite proxies `/api` to `:3001` (`vite.config.ts`). |
| **Prod** (`npm start`) | One Node process on `$PORT` (default 3001) | Express serves `/api/*`, static `dist/`, and an `index.html` fallback for every other GET (`server/index.js:152-159`). |

On boot the server runs `schema.sql` (`CREATE TABLE IF NOT EXISTS …`) and then starts listening (`server/index.js:163-168`). It shuts down cleanly on SIGTERM/SIGINT.

### Data-flow pattern (important for anyone changing the frontend)

There is **no client-side cache or store library**. `App.tsx` holds `transactions`, `income`, `categories`, and `settings` in `useState`. Every mutation follows the same steps:

1. The component calls a `lib/db.ts` function (POST/PATCH/DELETE).
2. On success it calls `onChanged()` / `onImported()` / `onAdded()`, all of which are `App.reload`.
3. `reload()` refetches **all four collections** and replaces state.
4. Each tab recomputes its derived data. `computeFlips` runs separately inside Dashboard, Transactions, Inventory, and Settings, each memoized on `[transactions, taxRate]`.

This is simple and fine at the current scale (about 3.4k transactions). If data grows by 10× or more, the first things to fix are full refetches and repeated FIFO passes.

---

## 2. Repository map

```
├── index.html, vite.config.ts, tsconfig*.json, postcss.config.js   Vite + TS + Tailwind v4 config
├── package.json            root; npm workspaces = ["server"]; scripts dev/build/start/lint
├── src/
│   ├── main.tsx            React root (StrictMode)
│   ├── App.tsx             sidebar nav, 7 tabs, global state, reload()
│   ├── index.css           Tailwind @theme tokens (ink/mist/gold/teal/profit/loss), fonts
│   ├── lib/
│   │   ├── db.ts           TS types (Transaction, IncomeEntry, Category, AppSettings) + API client
│   │   ├── parser.ts       log parsing strategies + delimited/column-mapping import
│   │   ├── stats.ts        computeFlips (FIFO), aggregate/item/daily stats
│   │   └── format.ts       coin/percent/date/hold-time formatting
│   ├── components/
│   │   ├── Dashboard.tsx   KPIs, date-range filter, cumulative profit chart, top items, insights
│   │   ├── Import.tsx      paste → parse → editable preview → dedupe → bulk insert
│   │   ├── ManualEntry.tsx single buy/sell form
│   │   ├── Transactions.tsx grouped-by-item list, filters, inline edit/delete
│   │   ├── Inventory.tsx   open positions + unmatched sells (from computeFlips)
│   │   ├── Income.tsx      non-trade income ledger + categories + pie chart
│   │   ├── Settings.tsx    tax rate, JSON backup/restore, CSV downloads, delete-all
│   │   └── ui.tsx          Card, Button, Input, Select, Label, Badge, MinSlider, Pagination, EmptyState
│   └── assets/             hero.png, react.svg, vite.svg — unused Vite scaffold leftovers
├── public/                 favicon.svg (used), icons.svg (unused)
├── server/
│   ├── index.js            Express app, all routes, static hosting, startup/shutdown
│   ├── dbStore.js          data access (SQL), row↔object mapping, CSV export, migrateCsvData()
│   ├── db.js               pg Pool (SSL only when NODE_ENV=production), query(), withTransaction()
│   ├── schema.sql          4 tables + indexes, run on every boot
│   ├── migrate.js          one-shot CSV → Postgres import (reads server/data/*.csv)
│   └── data/.gitkeep       old CSV location; *.csv/*.json are git-ignored
├── README.md               ⚠ still describes CSV-on-disk storage
└── POSTGRES_MIGRATION.md   step-by-step for the CSV → Railway Postgres move
```

---

## 3. Data model

```mermaid
erDiagram
  categories ||--o{ income : "category_id (ON DELETE SET NULL)"
  transactions {
    UUID id PK
    TEXT item_name "exact-match key for FIFO grouping"
    TEXT type "buy | sell (not constrained)"
    BIGINT quantity
    DOUBLE unit_price "net of fees for item-market sells"
    BIGINT total_price
    BIGINT timestamp "epoch ms"
    TEXT source "manual | import"
    TEXT counterparty "nullable"
    TEXT note "nullable"
  }
  income {
    UUID id PK
    BIGINT amount
    UUID category_id FK "nullable"
    TEXT source "free text: who it came from"
    TEXT note
    BIGINT timestamp "epoch ms"
  }
  categories {
    UUID id PK
    TEXT name
    TEXT color "hex"
  }
  settings {
    TEXT key PK "only bazaarTaxRate is used"
    TEXT value
  }
```

- IDs are UUIDs generated **server-side** (`crypto.randomUUID()`). The server ignores any `id` in a POST body.
- The DB uses snake_case and the API/TS types use camelCase. Mapping happens in `rowToTransaction`, `rowToIncome`, and `rowToCategory` in `dbStore.js`.
- Indexes: `transactions(timestamp DESC)`, `(item_name)`, `(type)`; `income(timestamp DESC)`, `(category_id)`.
- There are **no** unique constraints beyond the PKs, so duplicate trades are prevented only by the client-side check in Import.

---

## 4. HTTP API (`server/index.js`)

All routes are under `/api`. Bodies are JSON with a 5 MB limit. **No authentication. CORS is open to any origin.**

| Method | Path | Purpose |
|---|---|---|
| GET | `/transactions` | all transactions (server sorts ASC; client re-sorts DESC) |
| POST | `/transactions` | create one → 201 + created object |
| POST | `/transactions/bulk` | `{ transactions: [...] }` → inserts all in a single DB transaction |
| PATCH | `/transactions/:id` | shallow-merge update → 404 if missing |
| DELETE | `/transactions/:id` | delete one → 204 / 404 |
| DELETE | `/transactions` | **delete all** transactions |
| GET / PUT | `/settings` | `{ bazaarTaxRate }` (fraction, e.g. `0.0125`) |
| GET / POST | `/income` | list / create |
| PATCH / DELETE | `/income/:id` | update / delete |
| DELETE | `/income` | **delete all** income |
| GET / POST | `/categories` | list (sorted by name) / create |
| PATCH / DELETE | `/categories/:id` | update / delete (FK sets the category of linked income to NULL) |
| GET | `/export/json` | `{ version: 2, exportedAt, transactions, settings, income, categories }` |
| GET | `/export/{transactions,settings,income,categories}.csv` | CSV generated from PG on demand |
| POST | `/import/json` | `{ transactions, settings, income, categories, mode: 'merge'\|'replace' }` |

---

## 5. Core logic

### 5.1 Log import pipeline (`src/lib/parser.ts`, `src/components/Import.tsx`)

1. **Normalize.** Lines are trimmed and blanks dropped. A standalone timestamp line (`HH:MM:SS - DD/MM/YY`) is merged with the line after it (`mergeStandaloneTimestamps`).
2. **Auto-detect mode.** The parser tries `STRATEGIES` in order and the first match wins:
   1. **Torn trade log** (`TORN_RE`), e.g. `21:31:29 - 13/07/26 You bought 3x Xanax on Mancua's bazaar at $810,999 each for a total of $2,432,997`. It handles `a/an/some` (qty = 1), the item market vs. bazaars, `from/to <counterparty>`, and `after $X in fees`. With fees, **`total` is the net amount and `unit = total/qty`**, which can be fractional. The fee is written into `note`.
   2. `Bought 64x Foo for 123,456 coins (1,929 each)`
   3. `Sell offer filled: 64x Foo @ 1929 each`
   4. Pipe-delimited `Foo | BUY | 64 | 1929`

   Strategies 2–4 are generic leftovers that aren't Torn-specific.
3. **Column mode.** For pasted CSV/TSV, the user maps item, type, qty, price (unit or total), an optional counterparty column, and whether there's a header row. The `dateCol` field exists in `ColumnMapping` but **has no UI picker**, so it is always `null`.
4. **Preview.** Rows can be edited inline or removed. Rows the parser couldn't handle are highlighted.
5. **Dedupe.** Each row gets a key `lower(itemName)|type|qty|totalPrice|timestamp`, which is compared against loaded transactions and earlier rows in the same batch. "Skip duplicates" is on by default.
6. **Commit.** `POST /api/transactions/bulk` with `source: 'import'`, followed by `reload()`.

**Timestamps:** a Torn line's date is built with `new Date(y, m, d, h, m, s)`, so it is interpreted in the **browser's local timezone** (see Risks). Lines with no recognizable timestamp get synthetic ones: `now − (N − i) seconds`, which preserves paste order.

### 5.2 FIFO flip matching (`src/lib/stats.ts → computeFlips`)

- Transactions are grouped by **exact** `itemName` (case-sensitive) and sorted by timestamp ascending.
- A buy pushes a lot `{qty, unitPrice, timestamp}`.
- A sell consumes the oldest lots first. Each lot it consumes produces one `Flip`:
  - `cost = consumed × lot.unitPrice`
  - `gross = consumed × sell.unitPrice`
  - `tax = gross × taxRate`
  - `profit = gross − tax − cost`
  - `roi = profit / cost`
  - `holdMs = sellTs − buyTs`
- Sell quantity with no lots left becomes an **unmatched sell**. These are excluded from P&L and shown in Inventory.
- Lots left over at the end become **open positions** (quantity, average cost, oldest lot).
- `computeAggregateStats` → total profit/cost/tax, ROI, win/loss counts, win rate, best/worst flip, value of open positions.
- `computeItemBreakdown` → per-item profit, ROI, average margin, average hold time, sorted by profit.
- `computeProfitOverTime` → daily profit plus a cumulative running total, keyed by the local calendar day of the **sell**.
- Dashboard always matches against the **full** history and then filters flips by sell date for the selected range (7/30/90/all/custom).

### 5.3 Tax setting

`bazaarTaxRate` is applied to **every** sell. The parser already uses the post-fee total for item-market sells, so any non-zero rate double-counts those fees. The Settings page warns about this; the recommended value is 0%.

### 5.4 Additional Income

`Income` is a separate ledger for giveaways, payouts, and donations, with optional categories. It is **not** included in Dashboard P&L by design.

---

## 6. Running, configuring, deploying

**Requirements:** Node 20+ (Node 24 is on this machine) and a PostgreSQL connection string. Note that `node_modules` is not currently installed in this checkout.

```bash
npm install                 # root + server workspace
# set DATABASE_URL (shell or .env — note: nothing loads .env automatically; export it in the shell)
npm run dev                 # Vite :5173 + API :3001
npm run build               # tsc -b && vite build → dist/
npm start                   # build, then node server/index.js (serves API + dist/)
npm run lint                # oxlint
npm run db:init --workspace=server      # apply schema.sql
npm run db:migrate --workspace=server   # one-shot CSV → PG from server/data/*.csv (idempotent by id)
```

| Env var | Used in | Notes |
|---|---|---|
| `DATABASE_URL` | `server/db.js` | Required. The server logs a warning if it's missing and then fails at the schema step. |
| `PORT` | `server/index.js` | Default 3001. Railway injects this. |
| `NODE_ENV` | `server/db.js` | `production` turns on `ssl: { rejectUnauthorized: false }`. If a local connection to Railway's public PG URL fails over SSL, check this first. |

**Railway deployment.** This is described in `POSTGRES_MIGRATION.md` and wasn't verified here.

- One web service builds with `npm run build` and starts with `npm start`. Note that `start` builds again.
- Set the web service's `DATABASE_URL` to `${{Postgres.DATABASE_URL}}`.
- No Dockerfile, `railway.json`, or `Procfile` is checked in, so Railway auto-detects the setup.

---

## 7. History and status

| Commit | Date | What happened |
|---|---|---|
| `7a3009b` | 2026-08-25 | Initial app with CSV-file storage (`server/csvStore.js`). |
| `b2fca2b` | 2026-08-25 | Moved to PostgreSQL: added `db.js`, `dbStore.js`, `schema.sql`, `migrate.js`; removed `csvStore.js`. |
| `c953406`, `df541b2` | 2026-08-25 | **Real CSV data committed**: 3,438 transactions with trader names, 49 income rows, 7 categories. |
| `7a60aea` | 2026-08-28 | CSVs deleted from `HEAD`. `unit_price` changed from `BIGINT` to `DOUBLE PRECISION` in `schema.sql`. |

**Migration checklist status.** This can't be confirmed from code.

- Whether `db:migrate` was run against Railway is unknown. The deleted CSVs suggest it was.
- Steps 5–6 of `POSTGRES_MIGRATION.md` (verify row counts, then test add/edit/delete, exports, and category deletion) should be confirmed by whoever owns the Railway project.

---

## 8. Risks and known issues (highest priority first)

**Security and data loss**

1. **No authentication on a public URL.** Every endpoint is open, including `DELETE /api/transactions` and `DELETE /api/income`, and `cors()` allows any origin (`server/index.js:12`). Anyone who finds the Railway URL can read or wipe all data. Fix: shared-secret header or basic auth middleware, or Railway private networking plus an auth proxy.
2. **Restoring a JSON backup deletes income.** The backup export contains income and categories, but the client's `importAllData` sends only `transactions` and `settings` (`src/lib/db.ts:134`). In `replace` mode the server first runs `deleteAllIncome()` (`server/index.js:131-134`), so restoring a backup wipes all income and restores none. The mode is chosen through a `confirm()` dialog where **Cancel = replace everything** (`src/components/Settings.tsx:60`), which is easy to click by accident.
3. **Merge-mode restore duplicates everything.** The server strips IDs and inserts fresh rows (`server/index.js:139-143`), so restoring the same backup twice doubles the data.
4. **Private trade data is in git history.** `server/data/transactions.csv` (with trader names) and `income.csv` remain reachable through commits `c953406` and `df541b2`. If `github.com/ianurag100x/Bazaar-Tracker-TORN` is public, that data is public. Visibility wasn't checked because `gh` isn't installed here. Removing it needs a history rewrite (`git filter-repo`) plus a force-push.

**Correctness and robustness**

5. **Async errors can crash the server.** Express 4 does not catch rejected promises from `async` handlers. Under Node ≥15 an unhandled rejection kills the process by default, so **any DB error in a request takes the server down** until Railway restarts it. Fix: wrap handlers (`asyncHandler`) and add an error middleware, or move to Express 5. Moving to Express 5 also means changing `app.get('*')` to `app.get('/{*splat}')`.
6. **Integer columns, fractional inputs.** `quantity`, `total_price`, and `income.amount` are `BIGINT`, but the UI can produce fractions:
   - ManualEntry price uses `step=0.1`, and `total = unit × qty`.
   - Income amount uses `step=0.01`.
   - Editing a fee-adjusted item-market sell recomputes `totalPrice = qty × fractionalUnit` (`Transactions.tsx:325`).

   Postgres rejects these values, which leads to the crash in item 5. Fix: round on the client and server, or switch the columns to `NUMERIC`.
7. **Schema drift risk.** `unit_price` was changed to `DOUBLE PRECISION` only in `schema.sql`. `CREATE TABLE IF NOT EXISTS` never alters an existing table, so if the Railway table was created earlier it is still `BIGINT`. Fee-adjusted sells will then fail to insert. Check this, and fix it with `ALTER TABLE transactions ALTER COLUMN unit_price TYPE DOUBLE PRECISION;` if needed. There is no migration tool; add one (for example, numbered SQL files) before the next schema change.
8. **No server-side validation.** Request bodies are spread straight into inserts and updates, `type` isn't constrained to `buy`/`sell`, and required fields aren't checked.
9. **Timezone dependence.** Torn timestamps (TCT, which equals UTC) are parsed as browser-local time (`parser.ts:44`). Importing the same log from machines in different timezones shifts times and **defeats duplicate detection**, because the timestamp is part of the dedupe key. Fix: `Date.UTC(...)`.
10. **Dedupe is client-only and approximate.** Nothing enforces uniqueness in the DB. Rows with synthetic timestamps (no timestamp in the source line) never dedupe.
11. **Item names are case-sensitive in FIFO.** `Xanax` and `xanax` are matched as different items, but the dedupe key lowercases names, so the two disagree.
12. **Silent UI failures.** Mutations `await` without `try/catch`. Only the initial load shows an error, so a failed save just doesn't happen and nothing tells the user.

**Stale or cleanup items**

13. Text still says data is in CSV files: sidebar "Saved to CSV files on disk" (`App.tsx:100`), the Settings data card (`Settings.tsx:96-98`), and the `README.md` storage, architecture, and deploy sections. `POSTGRES_MIGRATION.md` says `server/.gitignore` ignores `data/`, but it actually ignores `data/*.csv` and `data/*.json`.
14. Unused: the `csv-stringify` dependency (CSV is hand-built in `toCsv`), `src/assets/*`, and `public/icons.svg`. `csv-parse` is used only by `migrateCsvData`.
15. The column-import `dateCol` has no UI picker, so imported CSV rows always get synthetic timestamps.
16. There are no tests at all. `stats.ts` and `parser.ts` are pure functions and are the obvious first targets, for example Vitest with fixtures of real Torn log lines.

---

## 9. Suggested next steps

1. Add auth (item 1) and an async error handler (item 5). These two changes remove the "anyone can wipe it" and "one bad input crashes it" failure modes.
2. Fix backup restore: send `income` and `categories` from the client, keep IDs and upsert instead of re-inserting, and replace `confirm()` with an explicit merge/replace choice (items 2–3).
3. Confirm the live `unit_price` column type and decide how to handle integer vs. fractional amounts (items 6–7).
4. Decide whether to scrub the CSVs from git history (item 4).
5. Update the stale CSV text and README (item 13).
6. Add unit tests for `parser.ts` and `stats.ts`, then parse Torn timestamps as UTC (item 9).
