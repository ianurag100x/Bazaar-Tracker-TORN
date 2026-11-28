-- Resume point for syncs that stop early on a newest-first log backlog (see src/lib/torn/logCursor.ts).
-- backfill_to: oldest second reached so far in the unfinished window [last_log_timestamp, backfill_to].
-- backfill_max: newest second seen while backfilling; becomes last_log_timestamp when the window is done.
alter table public.torn_connections
  add column backfill_to bigint,
  add column backfill_max bigint;
-- Not granted to users: internal sync state, written by the service role only.
