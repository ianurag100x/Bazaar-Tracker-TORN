-- Bazaar Flip Tracker v2 — schema
-- Money is numeric (exact). Times are timestamptz; the UI shows Torn City Time (UTC).

create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ---------------------------------------------------------------- profiles
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  display_name text,
  torn_player_id bigint,
  torn_name text,
  role text not null default 'member' check (role in ('owner', 'member')),
  tax_rate numeric not null default 0 check (tax_rate >= 0 and tax_rate < 1),
  monthly_goal numeric check (monthly_goal is null or monthly_goal >= 0),
  theme text not null default 'system' check (theme in ('system', 'light', 'dark')),
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_updated before update on public.profiles
  for each row execute function public.set_updated_at();

-- The first account becomes the owner; later accounts (invited) are members.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, display_name, role, invited_by)
  values (
    new.id,
    new.email,
    split_part(coalesce(new.email, ''), '@', 1),
    case when exists (select 1 from public.profiles where role = 'owner') then 'member' else 'owner' end,
    nullif(new.raw_user_meta_data ->> 'invited_by', '')::uuid
  )
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ------------------------------------------------------------ transactions
create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  item_name text not null check (length(btrim(item_name)) > 0),
  item_key text not null,
  torn_item_id integer,
  type text not null check (type in ('buy', 'sell')),
  quantity numeric not null check (quantity > 0),
  unit_price numeric not null check (unit_price >= 0),
  total_price numeric not null check (total_price >= 0),
  fees numeric not null default 0 check (fees >= 0),
  occurred_at timestamptz not null,
  source text not null check (source in ('torn_api', 'paste', 'manual', 'legacy')),
  counterparty text,
  note text,
  torn_log_id text,
  dedupe_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- NULLs are distinct, so manual rows without these keys never collide.
  constraint transactions_user_log_uniq unique (user_id, torn_log_id),
  constraint transactions_user_dedupe_uniq unique (user_id, dedupe_key)
);
create index transactions_user_time_idx on public.transactions (user_id, occurred_at desc);
create index transactions_user_item_idx on public.transactions (user_id, item_key);
create trigger transactions_updated before update on public.transactions
  for each row execute function public.set_updated_at();

-- Bulk insert that silently skips rows already stored (same id, Torn log id or dedupe key).
-- SECURITY INVOKER: RLS still applies, so a signed-in user can only insert for themselves;
-- the service role (sync job) can insert for any user. Returns the number inserted.
create or replace function public.insert_trades(p_user uuid, p_rows jsonb) returns integer
language plpgsql security invoker set search_path = public as $$
declare
  n integer;
begin
  with ins as (
    insert into public.transactions (
      id, user_id, item_name, item_key, torn_item_id, type, quantity, unit_price, total_price,
      fees, occurred_at, source, counterparty, note, torn_log_id, dedupe_key
    )
    select
      coalesce(nullif(r ->> 'id', '')::uuid, gen_random_uuid()),
      p_user,
      r ->> 'item_name',
      r ->> 'item_key',
      nullif(r ->> 'torn_item_id', '')::integer,
      r ->> 'type',
      (r ->> 'quantity')::numeric,
      (r ->> 'unit_price')::numeric,
      (r ->> 'total_price')::numeric,
      coalesce(nullif(r ->> 'fees', '')::numeric, 0),
      (r ->> 'occurred_at')::timestamptz,
      r ->> 'source',
      r ->> 'counterparty',
      r ->> 'note',
      r ->> 'torn_log_id',
      r ->> 'dedupe_key'
    from jsonb_array_elements(p_rows) as r
    on conflict do nothing
    returning 1
  )
  select count(*) into n from ins;
  return n;
end $$;

-- ------------------------------------------------------------------ income
create table public.income_categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(btrim(name)) > 0),
  color text not null default '#a3a39b',
  created_at timestamptz not null default now()
);
create index income_categories_user_idx on public.income_categories (user_id);

create table public.income (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  amount numeric not null check (amount > 0),
  category_id uuid references public.income_categories (id) on delete set null,
  source text not null check (length(btrim(source)) > 0),
  note text,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index income_user_time_idx on public.income (user_id, occurred_at desc);
create trigger income_updated before update on public.income
  for each row execute function public.set_updated_at();

-- --------------------------------------------------------------- watchlist
create table public.watchlist (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  item_name text not null,
  item_key text not null,
  torn_item_id integer,
  buy_target numeric check (buy_target is null or buy_target >= 0),
  sell_target numeric check (sell_target is null or sell_target >= 0),
  alert_in_app boolean not null default true,
  alert_email boolean not null default false,
  snoozed_until timestamptz,
  last_signal text check (last_signal is null or last_signal in ('buy', 'sell', 'watching')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint watchlist_user_item_uniq unique (user_id, item_key)
);
create trigger watchlist_updated before update on public.watchlist
  for each row execute function public.set_updated_at();

create table public.alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  watch_id uuid references public.watchlist (id) on delete cascade,
  item_name text not null,
  kind text not null check (kind in ('buy', 'sell')),
  market_price numeric not null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index alerts_user_time_idx on public.alerts (user_id, created_at desc);

-- -------------------------------------------------------------- Torn sync
create table public.torn_connections (
  user_id uuid primary key references auth.users (id) on delete cascade,
  key_cipher text not null,
  key_iv text not null,
  key_tag text not null,
  key_last4 text not null,
  sync_interval_minutes integer not null default 15 check (sync_interval_minutes in (5, 15, 30, 60)),
  paused boolean not null default false,
  status text not null default 'ok' check (status in ('ok', 'attention', 'error')),
  last_synced_at timestamptz,
  last_log_timestamp bigint,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger torn_connections_updated before update on public.torn_connections
  for each row execute function public.set_updated_at();

create table public.sync_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'ok' check (status in ('ok', 'warning', 'error')),
  new_trades integer not null default 0,
  duplicates integer not null default 0,
  unparsed integer not null default 0,
  message text
);
create index sync_runs_user_time_idx on public.sync_runs (user_id, started_at desc);

create table public.sync_review (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  source text not null check (source in ('torn_api', 'paste')),
  external_id text,
  raw jsonb not null,
  reason text not null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  constraint sync_review_user_ext_uniq unique (user_id, external_id)
);

-- Global Torn item catalog and price snapshots (shared by all users, written by the sync job).
create table public.items (
  torn_item_id integer primary key,
  name text not null,
  item_key text not null,
  type text,
  market_price numeric,
  updated_at timestamptz not null default now()
);
create index items_item_key_idx on public.items (item_key);

create table public.item_prices (
  torn_item_id integer not null references public.items (torn_item_id) on delete cascade,
  captured_at timestamptz not null default now(),
  market_price numeric not null,
  primary key (torn_item_id, captured_at)
);

-- Small key/value cache for the sync job (e.g. resolved trade log type ids).
create table public.torn_meta (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
