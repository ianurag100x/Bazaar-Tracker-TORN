-- Row level security: every user sees and changes only their own rows.
-- Anonymous visitors get nothing. Secret / system columns are protected with column grants.

revoke all on all tables in schema public from anon;
revoke execute on all functions in schema public from anon;

alter table public.profiles enable row level security;
alter table public.transactions enable row level security;
alter table public.income_categories enable row level security;
alter table public.income enable row level security;
alter table public.watchlist enable row level security;
alter table public.alerts enable row level security;
alter table public.torn_connections enable row level security;
alter table public.sync_runs enable row level security;
alter table public.sync_review enable row level security;
alter table public.items enable row level security;
alter table public.item_prices enable row level security;
alter table public.torn_meta enable row level security;

-- profiles: read/update own row; role, Torn id and invited_by are set by the server only.
create policy profiles_select_own on public.profiles for select to authenticated using (id = auth.uid());
create policy profiles_update_own on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
revoke insert, update, delete on public.profiles from authenticated;
grant update (display_name, torn_name, tax_rate, monthly_goal, theme) on public.profiles to authenticated;

-- Plain own-row tables.
create policy transactions_own on public.transactions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy income_categories_own on public.income_categories for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy income_own on public.income for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy watchlist_own on public.watchlist for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy alerts_own on public.alerts for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Torn connection: users may read non-secret columns and change paused / interval.
-- The encrypted key columns are never readable by users; the server writes them.
create policy torn_connections_select_own on public.torn_connections for select to authenticated using (user_id = auth.uid());
create policy torn_connections_update_own on public.torn_connections for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.torn_connections from authenticated;
grant select (user_id, key_last4, sync_interval_minutes, paused, status, last_synced_at, last_error, created_at, updated_at)
  on public.torn_connections to authenticated;
grant update (paused, sync_interval_minutes) on public.torn_connections to authenticated;

-- Sync history and review queue: read own; review items can be resolved or removed.
create policy sync_runs_select_own on public.sync_runs for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.sync_runs from authenticated;

create policy sync_review_select_own on public.sync_review for select to authenticated using (user_id = auth.uid());
create policy sync_review_update_own on public.sync_review for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy sync_review_delete_own on public.sync_review for delete to authenticated using (user_id = auth.uid());
revoke insert on public.sync_review from authenticated;

-- Shared catalog: readable by signed-in users, written only by the service role.
create policy items_read on public.items for select to authenticated using (true);
create policy item_prices_read on public.item_prices for select to authenticated using (true);
revoke insert, update, delete on public.items, public.item_prices from authenticated;

-- torn_meta: service role only (no policies => no access for users).
revoke all on public.torn_meta from authenticated;

grant execute on function public.insert_trades(uuid, jsonb) to authenticated;
