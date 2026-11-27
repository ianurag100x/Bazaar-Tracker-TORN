# Bazaar Flip Tracker v2 — Design

_Date: 2026-11-28 · Branch: `v2-rebuild` · Status: approved by the owner to build ("yes, build" / "yes go ahead")._

## 1. Intent

Rebuild the Torn City flip tracker from scratch. The current app is a Vite SPA plus an Express API on Railway Postgres. It has no auth, can crash on bad input, has several data-loss bugs and a dated UI (see the "Risks" section of the previous `HANDOVER.md`, which lives in git history on `main`).

The new app:

- is hosted on **Vercel**, with **Supabase** for the database and auth;
- is used by **the owner plus invited friends**, each with a private ledger;
- gets trades from the **Torn API automatically**, with paste-log and manual entry kept as fallbacks;
- is desktop-first;
- adds **live inventory value**, **per-item price history with buy/sell targets**, **goals & profit pace**, and a **watchlist with alerts**;
- has the approved look: the Papersky-style hero with top tab navigation and LeaseFlow-style cards, in two themes. **Midnight** (dark, gold) and **Greenback** (light, lime) share one layout, and the theme follows the OS by default with a manual toggle.

Design canvas (private): https://claude.ai/artifact/XL6wSYxqazVx1DQFPsJ9Yv. Pages 3 and 4 hold the approved screens.

## 2. Goals / non-goals / anti-goals

**Goals**
- Correct FIFO profit, trusted by the owner, with matching visible per sale.
- Safe by default: nothing is readable or writable without a session, and Postgres RLS isolates users.
- Never crash or silently drop data. Every input is validated, and unreadable rows go to a review queue.
- Easy for other agents to pick up: a living system record (`HANDOVER.md`), `AGENTS.md`, and git history in logical commits.

**Non-goals (v2.0)**
- Mobile-first layouts. Pages are responsive but tuned for desktop.
- Sharing ledgers between users.
- Email/Discord alert delivery. Alerts are in-app in v2.0; the email toggle is stored but not sent yet.
- Automated end-to-end browser tests. Domain logic gets unit tests.

**Anti-goals**
- Storing a Torn API key in plain text, or ever sending it to the browser after it has been saved.
- Any endpoint that deletes everything without an explicit confirmation step.

## 3. Approaches considered

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| A | **Next.js (App Router) on Vercel + Supabase via `@supabase/ssr`**: server components read data, server actions write, route handlers run cron/sync | Native to Vercel. Secrets stay server-side. One codebase. | **Chosen** |
| B | Keep the Vite SPA, talk to Supabase directly from the browser, use Supabase Edge Functions for sync | Smallest change from v1, but the Torn key decryption and sync would live in a second runtime (Deno) and the UI would be client-only | Rejected |
| C | Next.js + its own API layer over Supabase Postgres (no RLS, server-only DB access) | Hides Supabase features; auth and isolation have to be hand-rolled | Rejected |

**Sync scheduling.** Vercel Cron on the Hobby plan only runs once a day (at the time of writing), so the 15-minute sync is driven by **Supabase `pg_cron` + `pg_net`** calling the protected Vercel route `/api/cron/sync`. It also runs **on demand** ("Sync now", and automatically when a stale ledger is opened). On a Vercel Pro plan, `vercel.json` cron can replace pg_cron.

## 4. Architecture

```
Browser (React Server Components + small client islands)
   │  cookies (Supabase session)
   ▼
Next.js on Vercel
   ├─ middleware.ts ............ refreshes Supabase session, redirects signed-out users to /sign-in
   ├─ app/(app)/* .............. pages: dashboard, trades, inventory, items/[id], watchlist, income, sync, settings
   ├─ app/sign-in, auth/callback magic-link sign-in (signups disabled; invite-only)
   ├─ server actions ........... all writes, validated with zod, run as the user (RLS applies)
   ├─ app/api/cron/sync ........ CRON_SECRET-protected; syncs every due connection (service role)
   └─ lib/
       ├─ domain/ .............. pure TS: FIFO matching, stats, log parser, Torn log mapper (unit-tested)
       ├─ torn/ ................ Torn API v2 client (+ error mapping, rate-limit aware)
       ├─ crypto.ts ............ AES-256-GCM for Torn keys (TORN_KEY_SECRET)
       └─ supabase/ ............ server/browser/admin clients, generated types
   ▼
Supabase: Postgres (RLS on every user table) + Auth (email magic link, admin invites) + pg_cron/pg_net
   ▼
Torn API v2 (https://api.torn.com/v2, header `Authorization: ApiKey <key>`)
```

## 5. Data model (Postgres, `public` schema)

All user tables have `user_id uuid references auth.users on delete cascade` and an RLS policy `user_id = auth.uid()` for select, insert, update and delete. Money amounts are `numeric` (no float/bigint truncation). Times are `timestamptz`, and the UI shows **TCT (UTC)**.

- `profiles`: `id` (=auth uid, PK), `display_name`, `torn_player_id`, `torn_name`, `role` ('owner'|'member'), `tax_rate numeric` (default 0), `monthly_goal numeric`, `theme` ('system'|'light'|'dark'), timestamps. A row is created by trigger on `auth.users` insert.
- `transactions`: `id`, `user_id`, `item_name`, `item_key` (normalized lower-case name, used for FIFO grouping), `torn_item_id int null`, `type` ('buy'|'sell'), `quantity numeric > 0`, `unit_price numeric >= 0`, `total_price numeric >= 0`, `fees numeric default 0`, `occurred_at`, `source` ('torn_api'|'paste'|'manual'|'legacy'), `counterparty`, `note`, `torn_log_id text`, `dedupe_key text`, timestamps.
  - Unique `(user_id, torn_log_id)` and `(user_id, dedupe_key)` (partial, where not null).
- `income_categories`: `id`, `user_id`, `name`, `color`.
- `income`: `id`, `user_id`, `amount numeric`, `category_id` (FK, on delete set null), `source`, `note`, `occurred_at`.
- `watchlist`: `id`, `user_id`, `item_name`, `item_key`, `torn_item_id`, `buy_target`, `sell_target`, `alert_in_app bool`, `alert_email bool`, `snoozed_until`. Unique `(user_id, item_key)`.
- `alerts`: `id`, `user_id`, `watch_id`, `kind` ('buy'|'sell'), `market_price`, `created_at`, `read_at`.
- `torn_connections`: `user_id` PK, `key_cipher`, `key_iv`, `key_tag`, `key_last4`, `sync_interval_minutes` (default 15), `paused`, `last_synced_at`, `last_log_timestamp`, `last_nanostamp`, `last_error`. RLS lets the user read only the non-secret columns, through the `torn_connection_status` view; the cipher columns are only selected by the service role.
- `sync_runs`: `id`, `user_id`, `started_at`, `finished_at`, `status` ('ok'|'warning'|'error'), `new_trades`, `duplicates`, `unparsed`, `message`.
- `sync_review`: `id`, `user_id`, `source` ('torn_api'|'paste'), `raw jsonb`, `reason`, `created_at`, `resolved_at`. Unreadable log entries and paste lines go here.
- `items` (global, readable by any signed-in user, written by the service role): `torn_item_id` PK, `name`, `item_key`, `type`, `market_price numeric`, `updated_at`.
- `item_prices` (global): `torn_item_id`, `captured_at`, `market_price`. A snapshot is taken per sync run (at most hourly per item), which feeds the item price charts.

Invites: the owner uses **Supabase admin `inviteUserByEmail`** from a server action (service role, owner check). Public sign-ups are disabled in Supabase Auth settings, and sign-in uses `signInWithOtp({ shouldCreateUser: false })`.

## 6. Core logic

- **FIFO** (`lib/domain/fifo.ts`): groups by `item_key` (case-insensitive, unlike v1), sorts by `occurred_at` then `created_at`, and consumes the oldest lots. For each flip it computes cost, gross, `tax = gross × tax_rate`, fees already in `total_price`, profit, ROI and hold time. It outputs `flips`, `openPositions` (lots with avg cost), and `unmatchedSells`. Each sell also gets a `matches[]` list (which lots it consumed) for the Trades drawer.
- **Stats**: aggregate KPIs, per-item breakdown, daily profit and cumulative series, win rate by day, goal pace (`needed per day = (goal − month-to-date) / days left`), and an inventory valuation that joins open positions to `items.market_price`.
- **Watchlist signals**: `sell window` when market ≥ sell_target, `buy window` when market ≤ buy_target, otherwise the distance to the nearest target. Alerts are created on the transition into a window, once per window and not while snoozed.
- **Paste parser** (`lib/domain/parser.ts`): ported from v1, with **Torn timestamps parsed as UTC** (fixes v1 timezone drift) and a dedupe key of `item_key|type|qty|total|occurred_at`. CSV column mapping now includes a date column.
- **Torn sync** (`lib/torn/sync.ts`):
  1. Resolve trade log type IDs by fetching `/torn/logtypes` and matching titles for bazaar/item-market buy/sell (cached).
  2. Page `/user/log?log=<ids>&from=<last>` using `_metadata.nanostamp`.
  3. Map each entry through `lib/domain/tornLog.ts`, a defensive reader of the dynamic `data`. Mapped entries are upserted on `(user_id, torn_log_id)`; unmapped entries go to `sync_review` with the raw JSON.
  4. Refresh `items` from `/torn/items` (at most hourly) and snapshot prices.
  5. Evaluate watchlist alerts.
  6. Record a `sync_runs` row.

  Torn error codes 2/16/18/13 mark the connection as needing attention, 5 backs off, and 17/24/9 are retried next run.
- **Legacy import**: accepts the v1 JSON backup (`version: 2` from `/api/export/json`). It upserts transactions, income and categories **keeping their original UUIDs**, so re-importing doesn't duplicate, and copies `bazaarTaxRate` to the profile. Source is `legacy`.

## 7. Screens (from the canvas)

The shared hero header is a full greeting on Overview and compact elsewhere. It has tabs for Overview · Trades · Inventory · Items & prices · Watchlist · Income · Import & sync, plus a Search pill and account/alerts buttons. Settings is in the account menu. Screens: Dashboard, Trades (with edit drawer + FIFO matches), Inventory (allocation bar, ready-to-sell, positions, unmatched), Item detail (price chart with your trades, targets & alerts, flips, open lots), Watchlist, Import & sync (API connection, activity, paste + preview, legacy JSON import), Income (categories + list), Settings (profile/Torn name, tax rate, monthly goal, theme, invite friends, export CSV/JSON), and Sign in.

## 8. Decided by the owner vs left to the builder

**Owner decided:** Vercel + Supabase, invited friends with private data, API sync + paste, desktop-first, the four new features, Midnight layout + Greenback light theme, git history, and a records file for future agents.

**Builder's calls** (documented here, changeable):
- Next.js App Router and Tailwind v4.
- Custom SVG charts instead of a chart library.
- AES-GCM app-level key encryption.
- Scheduling via pg_cron, with in-app alerts only in v2.0.
- Theme follows the OS by default.
- Supabase migrations kept as SQL files in `supabase/migrations/`.
- The old app is removed on this branch but stays on `main` until cutover.

## 9. Setup the owner must do (cannot be automated from here)

1. Supabase project `tzgxxeffscyqpzxsdvkg`: run the SQL migrations, turn off public sign-ups, set the Site URL / redirect URLs, and enable pg_cron + pg_net (optional schedule SQL is provided).
2. Put `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `TORN_KEY_SECRET` and `CRON_SECRET` in `.env.local` and in the Vercel project env.
3. Create the Vercel project from this repo/branch, then sign in and mark yourself owner (the first account is promoted automatically by the migration).
