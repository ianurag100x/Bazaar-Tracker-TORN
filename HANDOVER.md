# Bazaar Flip Tracker: system record

This is the living record of the system, its features and every improvement. **Anyone changing the project, human or agent, updates this file in the same commit**, at minimum the [Changelog](#changelog). Start with [AGENTS.md](AGENTS.md) for the working rules.

_Last updated 2026-11-28 · branch `v2-rebuild` · v2.0.0_

---

## TL;DR

- **What it is:** a private Torn City trade ledger for the owner and the friends they invite.
  - Trades sync from the Torn API (or are pasted / entered by hand).
  - Sales are matched to buys first-in-first-out (FIFO) for real profit.
  - Unsold stock is valued at live Torn market prices.
  - Watchlist targets raise in-app alerts.
- **Stack:** Next.js 16 (App Router, React 19, TypeScript, Tailwind 4) on **Vercel**, plus **Supabase** (Postgres with row-level security, email magic-link auth, pg_cron). Business logic is pure TypeScript in `src/lib/domain`, unit-tested with Vitest.
- **Design:** the Papersky-style reeded hero with folder-tab navigation and LeaseFlow-style cards. It comes in two themes from the same layout, light **Greenback** and dark **Midnight**, following the OS by default. Design canvas (private): https://claude.ai/artifact/XL6wSYxqazVx1DQFPsJ9Yv (pages 3–4 are the approved screens).
- **State:** feature-complete for v2.0 and verified by tests, `db:check`, lint, typecheck and build. **Not yet run against a live Supabase project or deployed.** See [Setup](#setup-and-deploy) and [Verification](#verification-status).
- **History:** v1 (Vite + Express + Railway Postgres) lives on `main`. Its review is archived in [docs/legacy/v1-handover.md](docs/legacy/v1-handover.md).

---

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI["Server-rendered pages<br/>+ small client forms"]
  end
  subgraph Vercel["Next.js 16 on Vercel"]
    P["src/proxy.ts<br/>refresh session, redirect to /sign-in"]
    RSC["app/(app)/* pages<br/>getLedger() per request"]
    SA["Server actions<br/>zod-validated writes"]
    CRON["/api/cron/sync<br/>CRON_SECRET"]
    EXP["/api/export/*"]
    DOM["lib/domain<br/>FIFO · stats · parsers · watch"]
    TORN["lib/torn<br/>client · paging · sync"]
  end
  subgraph Supabase
    AUTH["Auth<br/>magic link · invites"]
    PG[("Postgres + RLS<br/>transactions · income · watchlist<br/>alerts · torn_connections · items …")]
    PGCRON["pg_cron + pg_net<br/>every 15 min"]
  end
  TAPI["Torn API v2<br/>api.torn.com/v2"]

  UI --> P --> RSC
  UI --> SA
  RSC --> DOM
  RSC -->|"user session (RLS)"| PG
  SA -->|"user session (RLS)"| PG
  SA -->|"service role: keys, invites"| PG
  SA --> TORN
  CRON --> TORN
  TORN -->|"service role"| PG
  TORN --> TAPI
  PGCRON -->|"HTTP POST + Bearer"| CRON
  P --> AUTH
```

**Request flow.**
1. The proxy refreshes the Supabase cookie and bounces signed-out users to `/sign-in`.
2. Each page calls `getLedger()` (`src/lib/data/ledger.ts`). It is cached per request with React `cache`, and loads the profile, **all** trades (paged past PostgREST's 1000-row cap), item prices, watchlist and counts, then computes FIFO once.
3. Pages render from that.
4. Writes go through server actions that validate with zod and run as the user, so Postgres RLS enforces ownership.
5. Only four places use the service role:
   - the sync job,
   - saving a Torn key,
   - owner invites and the member list,
   - the shared item catalog.

**Why Cache Components are off.** Every page depends on the session cookie. With Next 16 `cacheComponents`, every cookie read must sit inside `<Suspense>`, which adds complexity for no gain here (see `next.config.ts`).

---

## Repo map

```
src/
  proxy.ts                     Next 16 "proxy" (was middleware): session refresh + auth redirect
  app/
    layout.tsx, providers.tsx  fonts, next-themes (data-theme light|dark, default = OS)
    globals.css                ALL theme tokens (light = Greenback, dark = Midnight) + Tailwind @theme
    sign-in/                   magic-link sign-in (invite-only copy, no account enumeration)
    auth/callback|confirm|sign-out   PKCE code exchange · token-hash verify (invites) · sign out
    (app)/                     signed-in pages, each renders its own <Hero>
      page.tsx                 Dashboard
      trades/                  ledger + add/edit drawer + actions (saveTrade, deleteTrade, markAlreadyOwned)
      inventory/               live valuation, share bar, ready-to-sell, unmatched sells
      items/, items/[key]/     item list · item detail (price chart, targets, flips, lots)
      watchlist/               signals, table, add form, alerts + actions (saveWatch, snooze, remove, markAlertsRead)
      income/                  other income + categories
      settings/                profile, tax, goal, theme, invites, exports
      sync/                    Torn key, sync now/interval/pause, activity, paste import, legacy import, review queue
    api/cron/sync/             scheduled sync endpoint
    api/export/[kind]/         trades.csv · income.csv · backup.json
  components/
    shell/Hero.tsx             reeded hero, greeting/title, chips, folder tabs, search, account menu
    shell/ThemeToggle.tsx      system → light → dark
    ui.tsx                     Card, Kpi, StatusPill, TypeTag, btn(), Segmented, Field, …
    charts.tsx                 LineArea, RateBars, ShareBar, PriceChart (SVG, theme vars)
    forms.tsx                  TradeForm, WatchForm, DeleteTradeButton (client)
    bits.tsx, icons.tsx        Initials, SignalPill · stroke icons
  lib/
    domain/                    PURE logic + tests: types, itemKey, fifo, stats, format, dedupe,
                               parser (paste/CSV), tornLog (API log mapper), legacy (v1 backup), watch
    torn/                      client (fetch + error mapping), paging (order-agnostic), sync (server-only)
    supabase/                  server (user), admin (service role), types (hand-written Database type)
    data/ledger.ts             getLedger(), fetchAll(), toTrade()
    auth.ts, env.ts, clock.ts, crypto.ts, csv.ts, validation.ts
supabase/
  migrations/                  20261128000001_init.sql (schema), 20261128000002_rls.sql (policies/grants)
  optional/schedule_sync.sql   pg_cron job that calls /api/cron/sync every 15 min
scripts/check-migrations.mjs   `npm run db:check`: runs migrations in PGlite and asserts RLS rules
docs/superpowers/specs|plans   v2 design spec and implementation plan
docs/legacy/v1-handover.md     review of the old app (risks the rebuild fixed)
```

---

## Data model

Money is `numeric` (exact), so the v1 bug where fractional prices crashed `BIGINT` columns can't happen. Times are `timestamptz`, and the UI always shows **TCT = UTC**.

```mermaid
erDiagram
  auth_users ||--|| profiles : "trigger creates"
  auth_users ||--o{ transactions : owns
  auth_users ||--o{ income : owns
  income_categories ||--o{ income : "on delete set null"
  auth_users ||--o{ watchlist : owns
  watchlist ||--o{ alerts : raises
  auth_users ||--o| torn_connections : "encrypted key"
  auth_users ||--o{ sync_runs : history
  auth_users ||--o{ sync_review : "unreadable log entries"
  items ||--o{ item_prices : "hourly snapshots"
```

| Table | Key points |
|---|---|
| `profiles` | Created by trigger. **The first account becomes `owner`**; later ones are `member`. Users can update only `display_name, torn_name, tax_rate, monthly_goal, theme` (column grants). |
| `transactions` | `type` buy\|sell, `quantity > 0`, `item_key` = normalized name for FIFO, `source` torn_api\|paste\|manual\|legacy. Unique `(user_id, torn_log_id)` and `(user_id, dedupe_key)`. |
| `insert_trades(p_user, p_rows jsonb)` | Bulk insert with `ON CONFLICT DO NOTHING`. Returns the number inserted. SECURITY INVOKER, so RLS still applies. |
| `income`, `income_categories` | Other income, kept separate from flip profit. |
| `watchlist`, `alerts` | One watch row per item. `last_signal` makes alerts fire once per window. |
| `torn_connections` | `key_cipher/iv/tag` are **not readable by users** (column grants). Users can read status columns and update `paused`, `sync_interval_minutes`. |
| `sync_runs`, `sync_review` | Run history; Torn log entries we couldn't map (raw JSON + reason). |
| `items`, `item_prices`, `torn_meta` | Shared Torn catalog (readable by signed-in users, written by the service role); hourly price snapshots; sync cache (`trade_log_types`, `items_refreshed_at`). |

`dedupeKey = item_key|type|quantity|total(2dp)|unix_seconds`. Every source computes it the same way, so a pasted line and the API copy of the same trade collide and are stored once.

---

## Core logic (`src/lib/domain`, all unit-tested)

- **FIFO** (`fifo.ts`):
  - Grouping is by `item_key`, so it's case- and whitespace-insensitive (v1 wasn't).
  - Trades are ordered by time, with buys before sells in the same second.
  - Gross proceeds are pro-rated from the sell's `totalPrice`, so fee-adjusted fractional prices don't drift.
  - `profit = gross − gross×taxRate − cost`.
  - Outputs: flips, open positions (with lots), unmatched sells, and `matchesBySell` (shown in the Trades drawer).
- **Stats** (`stats.ts`):
  - `aggregate` (period stats use the **sell** date), `itemBreakdown`, `dailyProfit` (zero-filled UTC days), `dailyWinRate`.
  - `goalPace`: `needed/day = remaining / days left in the UTC month`. "Behind" means more than 1.25× the 30-day average.
  - `valueInventory`: unpriced items count at cost and are excluded from unrealized profit.
- **Watch** (`watch.ts`): `sell` when market ≥ sell target, `buy` when market ≤ buy target, otherwise the distance and progress to the nearest target.
- **Paste parser** (`parser.ts`):
  - Torn trade lines, with "a/an/some" meaning 1 and "after $X in fees" handled.
  - Timestamps are parsed as **UTC**. v1 used browser local time; that bug is fixed.
  - Standalone timestamp lines are rejoined, and there is a CSV/TSV column mapper.
- **Tax rate:** stored as a fraction. Item-market sells are already net of fees in the logs, so the recommended rate is 0 (otherwise fees are double-counted).

---

## Torn API sync (`src/lib/torn`)

Verified against the official v2 spec (https://www.torn.com/swagger/openapi.json, v6.22.0) on 2026-11-28:

- **Base and auth:** base `https://api.torn.com/v2`, header `Authorization: ApiKey <key>`. Limit: 100 requests/min per user. Responses are cached about 30 s.
- **Logs:** `GET /user/log?log=<ids>&from&to&limit≤100&nanostamp`. This **requires a Full access key**.
  - Entry shape: `{ id, timestamp, details:{id,title,category}, data:{…dynamic…}, params }`.
  - **`data` is undocumented ("dynamic key-value pairs")**, and so are trade log type IDs.
- **Our handling of the gaps:**
  - Trade log type IDs are found **by title** from `GET /torn/logtypes`: "Bazaar buy/sell", "Item market buy/sell". They're cached in `torn_meta` for a week.
  - `mapTornLog` reads the known spellings (`items[].{id,qty}`, `item`, `quantity|qty|amount`, `cost_each|price`, `cost_total|total`, `fee`, `seller|buyer`). Anything it can't read goes to `sync_review` with the raw JSON. **Check the review queue after the first real sync and extend `tornLog.ts` if Torn uses other keys.**
  - Paging (`paging.ts`) detects whether pages are newest-first or oldest-first and walks the window. It falls back to `_metadata.nanostamp` when 100+ entries share a second, and caps at 20 pages per run (the rest continue next run).
- **Prices:** `GET /torn/items`, using the `value.market_price` field. The shared `items` table refreshes at most hourly. `item_prices` gets one snapshot per item per hour, only for items the syncing user traded in the last 90 days or watches.
- **The first sync starts after the newest stored trade** (or 30 days back if there are none). This is so a legacy import, whose times may be shifted, isn't duplicated.
- **Errors:**
  - 2 = bad key, 16 = not Full access, 18/13 = paused or disabled. These set the connection to `attention`.
  - 5/8 = rate limited, 9/17/24 = try again later. These are retried next run.
  - Messages are human-readable on the sync page.
- **Scheduling:** `/api/cron/sync` (Bearer `CRON_SECRET`, 50 s budget, due-first) is called every 15 min by **Supabase pg_cron** (`supabase/optional/schedule_sync.sql`). Vercel Hobby cron runs only daily, which is why pg_cron does it. Users can also press "Sync now"; saving a key runs a first sync.

---

## Environment variables

| Name | Where | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | all | `https://tzgxxeffscyqpzxsdvkg.supabase.co` (owner's project) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | all | or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` |
| `SUPABASE_SERVICE_ROLE_KEY` | server | or `SUPABASE_SECRET_KEY`. Sync, key storage, invites, catalog. **Never expose it.** |
| `TORN_KEY_SECRET` | server | 32 random bytes, base64. Encrypts Torn keys. **Changing it makes saved keys unreadable** (users re-enter them). |
| `CRON_SECRET` | server | Shared with the pg_cron job. |
| `NEXT_PUBLIC_SITE_URL` | all | Magic-link and invite redirects, e.g. `https://<app>.vercel.app`. |

The template is `.env.example`. `.env.local` is git-ignored.

---

## Setup and deploy

1. **Supabase** (project `tzgxxeffscyqpzxsdvkg`):
   1. In the SQL editor, run `supabase/migrations/20261128000001_init.sql`, then `…000002_rls.sql`. Or link the project and run `npx supabase db push`.
   2. Under **Auth → Sign In / Providers → Email**, turn **off** "Allow new users to sign up" (the app is invite-only).
   3. Under **Auth → URL Configuration**, set the Site URL to the app URL and add `<app>/auth/callback` and `<app>/auth/confirm` to the redirect URLs (plus `http://localhost:3000/...` for local dev).
   4. Under **Auth → Email Templates**:
      - Set *Invite user* to link to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite`.
      - Set *Magic link* to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email`. This works across devices; the default PKCE link also works through `/auth/callback`.
   5. Create **your own account first**: Auth → Users → *Invite user* (or *Add user*) with your email. The first profile becomes `owner`.
   6. Optional: enable the `pg_cron` and `pg_net` extensions, fill in and run `supabase/optional/schedule_sync.sql`.
2. **Vercel:** import the repo (branch `v2-rebuild` until merged). The framework preset is Next.js. Add all the env vars above and deploy. Update `NEXT_PUBLIC_SITE_URL` and the Supabase URLs to the deployed domain.
3. **Bring the old data across:**
   1. In the v1 app: Settings → *Export JSON backup*.
   2. In v2: Import & sync → *Import from the old tracker*. If v1 ran in your local time zone (UTC−5, for example), pick "+5 hours" to correct the times.
   3. Re-importing the same file is safe because the original ids are kept.
4. **Connect Torn:** Import & sync → paste a **Full access** API key. That runs the first sync. Check the review queue.

Local dev: `npm install`, fill in `.env.local`, then `npm run dev` → http://localhost:3000.

---

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Dev server (Turbopack). |
| `npm test` | Vitest unit tests (domain, validation, crypto, Torn client, paging, CSV). |
| `npm run db:check` | Applies the migrations to an in-memory Postgres (PGlite) and asserts the RLS rules. **Run it after any SQL change.** |
| `npm run lint` | ESLint (Next + React Compiler rules). |
| `npm run typecheck` | `next typegen && tsc --noEmit`. |
| `npm run build` | Production build. |

---

## Features (v2.0)

- **Access:**
  - Invite-only magic-link sign-in.
  - The owner invites friends by email, and each person gets a private ledger, enforced by RLS.
  - The first account is the owner.
- **Dashboard:**
  - Realized profit with a previous-period comparison and 7/30/90/all ranges.
  - Monthly goal pace.
  - Win rate with 14-day bars, best hour, best item and losing days.
  - KPI row with live inventory value.
  - Top items with watchlist signals.
  - Review queue and sync card.
- **Trades:**
  - Search and filters, a day-grouped ledger with matched profit per sale, and paging.
  - An add/edit drawer that shows exactly which buy lots each sale consumed.
  - Delete with confirmation.
- **Inventory:**
  - Cost vs live market value, unrealized profit, aging stock, and stock below cost.
  - A share-of-value bar with a concentration note, and "Ready to sell" from your targets.
  - Unmatched sells, each with *Add missing buy* or *Already owned* (matched at the sale price, so no fake profit).
- **Items:**
  - A list of everything you've traded.
  - Item detail: price history with your buys and sells, target lines, targets & alerts, a suggested buy price from your median sell, recent flips and open lots.
- **Watchlist:**
  - Signal cards (sell or buy window, with estimated profit), snooze for 1h, 24h change, and distance-to-target bars.
  - In-app alerts raised by the sync.
- **Other income:** entries and colour categories, kept out of flip profit.
- **Import & sync:**
  - Torn API key: validated, Full access only, encrypted.
  - Sync now, interval, pause, and activity history.
  - Paste-log import with a new / already stored / fix-it preview.
  - Old-tracker JSON import with time-zone correction.
  - A queue for unreadable log entries.
- **Settings:** names, tax rate, monthly goal, theme, friends, and exports (trades CSV, income CSV, JSON backup). CSV export neutralises spreadsheet formulas.
- **Themes:** light Greenback and dark Midnight, following the device by default with a toggle in the account menu.

---

## Improvements vs v1

Each line is mapped to the v1 risks in `docs/legacy/v1-handover.md` §8.

| v1 risk | v2 |
|---|---|
| 1. No auth; anyone could `DELETE` everything | Supabase auth plus RLS on every table; anonymous users get nothing; there's no delete-all endpoint. Asserted by `db:check`. |
| 2. Backup restore deleted income | No destructive restore. The legacy import is additive and keeps ids. |
| 3. Merge restore duplicated everything | Original ids and dedupe keys mean `ON CONFLICT DO NOTHING`, so re-import is idempotent (tested). |
| 4. Trade CSVs in git history | v2 stores nothing in the repo; `.env*` is ignored. **The v1 history still contains them**: scrub with `git filter-repo` if the repo is public. |
| 5. Async errors crashed Express | No Express. Server actions return errors; route handlers catch; the sync never throws (it records the error). |
| 6. BIGINT vs fractional prices | `numeric` everywhere (tested with fractional and >2^31 values). |
| 7. Schema drift (`CREATE TABLE IF NOT EXISTS`) | Versioned migrations in `supabase/migrations`, checked by `db:check`. |
| 8. No server validation | zod on every action (trade, watch, income, settings, key, import). |
| 9. Local-timezone parsing | Torn times parsed as UTC; the legacy import offers an hour shift. |
| 10. Approximate, client-only dedupe | DB-enforced unique keys shared across API, paste and legacy. |
| 11. Case-sensitive FIFO | `item_key` normalization (tested). |
| 12. Silent UI failures | Every form shows a success or error message; the error boundary explains missing configuration. |
| 13–16. Stale copy, unused deps, missing date column, no tests | Rewritten copy, lean dependencies, date column in CSV mapping, 52 unit tests plus a DB check. |

---

## Decisions log

Calls made during the build, so they can be revisited:

- Next.js App Router over a Vite SPA plus Edge Functions (secrets stay server-side; one runtime).
- pg_cron instead of Vercel Cron (Hobby cron is daily only).
- Cache Components off (all pages are per-user).
- No browser Supabase client (all data access is server-side).
- AES-GCM app-level key encryption rather than Supabase Vault (portable, tested).
- The theme is stored in the browser (next-themes), not synced to the profile.
- Add and edit trades in a side drawer driven by the URL (`?add=1`, `?tx=<id>`), not a modal.
- "Already owned" = a buy at the sale price, so no profit is counted.
- The first sync starts after the newest stored trade.
- Price snapshots only for traded or watched items, hourly.
- Old-backup duplicates inside one file are dropped and counted.
- Sign-in never reveals whether an email has an account.
- The email alert toggle is stored, but sending isn't built yet.

---

## Known gaps / next steps

1. **First live run.** Apply the migrations, configure auth, deploy, connect a real key, then inspect `sync_review` and extend `mapTornLog` for any Torn `data` keys it doesn't know.
2. **Email or Discord alert delivery** (the toggle exists; only in-app alerts are built).
3. **Restoring v2 JSON backups.** Export exists; import only handles v1 backups.
4. **Income category rename** (delete and re-add for now) and editing an income entry (delete and re-add).
5. **Mobile polish.** Pages are responsive, but they're designed desktop-first.
6. **End-to-end tests** (Playwright against a Supabase branch) and generated DB types (`supabase gen types`) instead of the hand-written `types.ts`.
7. **Scrub the v1 CSVs from git history** if the GitHub repo is public.

---

## Verification status

Results at the end of the v2.0 build (2026-11-28):

- `npm test`: 52/52 unit tests pass across 11 files (domain FIFO and stats, parser, Torn log mapper, legacy import, watch signals, validation, CSV, crypto, Torn error mapping, paging).
- Browser check: the sign-in page renders correctly in both themes at desktop and narrow widths. Without Supabase keys, signed-in pages show the "app isn't configured yet" message instead of crashing.
- `npm run db:check`: migrations apply, and the RLS checks pass (own rows only, no cross-user inserts, encrypted key not readable, role not writable, anonymous blocked, duplicates skipped).
- `npm run lint`, `npm run typecheck`, `npm run build`: pass.
- **Not verified:** a live Supabase project, a real Torn key or a Vercel deployment. These need the owner's keys (see Setup). The screens follow the approved canvas but have not been compared side by side against real data.

---

## Changelog

Newest first. Add a line for every change: date, what changed, and why.

- **2026-11-28 · v2.0.0.** Full rebuild on `v2-rebuild`:
  - Next.js 16 + Supabase.
  - Invite-only auth with RLS.
  - Exact money columns.
  - FIFO and stats domain with tests.
  - Dashboard, Trades, Inventory, Items, Watchlist, Income, Settings and Import & sync screens in light (Greenback) and dark (Midnight) themes.
  - Torn API v2 sync with encrypted keys, pg_cron scheduling, paste and legacy import, review queue, alerts, and exports.
  - Migrations with a PGlite RLS check.
  - This record and `AGENTS.md`.
- **2026-11-28 · docs.** Design spec, implementation plan, and the v1 handover archived to `docs/legacy/`.
- **2026-08 (v1, `main`).** Vite + Express on Railway Postgres; CSV → Postgres migration.
