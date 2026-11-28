# Bazaar Flip Tracker

Bazaar Flip Tracker is a private trade ledger for Torn City flippers. It syncs your trades from the Torn API and matches every sale to the buy it came from (FIFO), so you see real profit. It values unsold stock at live market prices and alerts you when a watched item reaches your buy or sell target. It's invite-only: the owner invites friends, and each person gets their own private ledger.

- **Stack:** Next.js 16 on Vercel · Supabase (Postgres + RLS, magic-link auth, pg_cron) · TypeScript · Tailwind 4
- **Themes:** light "Greenback" and dark "Midnight". By default it follows your device.

## Quick start

```bash
npm install
cp .env.example .env.local   # fill in Supabase keys, TORN_KEY_SECRET, CRON_SECRET
npm run dev                  # http://localhost:3000
```

Before first use, you need to apply the database migrations and configure Supabase Auth. Follow **[HANDOVER.md → Setup and deploy](HANDOVER.md#setup-and-deploy)**.

## Docs

- **[HANDOVER.md](HANDOVER.md)** is the system record: architecture, data model, Torn API notes, features, improvements and changelog.
- **[AGENTS.md](AGENTS.md)** has the rules and commands for anyone (or any agent) working on the code.
- `docs/superpowers/specs/` and `docs/superpowers/plans/` hold the v2 design and build plan. `docs/legacy/` holds the review of the v1 app.

_Bazaar Flip is a fan-made tool and isn't affiliated with Torn._
