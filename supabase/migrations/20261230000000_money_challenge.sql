-- 365-Day Money Challenge. All objects are prefixed mc_ so they can share a
-- Supabase project with other apps without touching their tables.

create table public.mc_challenges (
  user_id     uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  start_date  date not null,
  duration    smallint not null default 365 check (duration in (365, 366)),
  updated_at  timestamptz not null default now()
);

create table public.mc_funds (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 120),
  category    text not null default 'Liquid' check (category in ('Liquid', 'Overnight', 'Other')),
  created_at  timestamptz not null default now(),
  unique (user_id, id)
);

create table public.mc_transactions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  type        text not null check (type in ('saving', 'withdrawal', 'invest', 'redeem')),
  date        date not null,
  amount      numeric(14, 2) not null check (amount > 0),
  day_number  smallint check (day_number between 1 and 366),
  fund_id     uuid,
  nav         numeric(14, 4) check (nav > 0),
  units       numeric(18, 4) check (units > 0),
  note        text not null default '' check (char_length(note) <= 200),
  created_at  timestamptz not null default now(),
  foreign key (user_id, fund_id) references public.mc_funds (user_id, id) on delete restrict,
  -- A saving belongs to a day; an investment move belongs to a fund; never both.
  constraint mc_transactions_shape check (
    case
      when type = 'saving' then day_number is not null and fund_id is null and nav is null and units is null
      when type = 'withdrawal' then day_number is null and fund_id is null and nav is null and units is null
      else day_number is null and fund_id is not null and nav is not null and units is not null
    end
  )
);

create table public.mc_nav_entries (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  fund_id     uuid not null,
  date        date not null,
  nav         numeric(20, 8) not null check (nav > 0),
  created_at  timestamptz not null default now(),
  foreign key (user_id, fund_id) references public.mc_funds (user_id, id) on delete cascade,
  unique (user_id, fund_id, date)
);

create index mc_transactions_user_date_idx on public.mc_transactions (user_id, date);
create index mc_transactions_user_fund_idx on public.mc_transactions (user_id, fund_id);

alter table public.mc_challenges   enable row level security;
alter table public.mc_funds        enable row level security;
alter table public.mc_transactions enable row level security;
alter table public.mc_nav_entries  enable row level security;

create policy "Own rows" on public.mc_challenges   for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Own rows" on public.mc_funds        for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Own rows" on public.mc_transactions for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Own rows" on public.mc_nav_entries  for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on public.mc_challenges, public.mc_funds, public.mc_transactions, public.mc_nav_entries from anon;
grant select, insert, update, delete
  on public.mc_challenges, public.mc_funds, public.mc_transactions, public.mc_nav_entries to authenticated;

-- Restore a backup, or reset, in one transaction: either everything is
-- replaced or nothing changes. Runs with the caller's own permissions.
create function public.mc_replace_all(payload jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Not signed in';
  end if;

  delete from public.mc_transactions where user_id = uid;
  delete from public.mc_nav_entries  where user_id = uid;
  delete from public.mc_funds        where user_id = uid;
  delete from public.mc_challenges   where user_id = uid;

  if payload -> 'challenge' is not null and payload -> 'challenge' <> 'null'::jsonb then
    insert into public.mc_challenges (user_id, start_date, duration)
    values (uid, (payload #>> '{challenge,start_date}')::date, (payload #>> '{challenge,duration}')::smallint);
  end if;

  insert into public.mc_funds (id, user_id, name, category)
  select f.id, uid, f.name, f.category
  from jsonb_to_recordset(coalesce(payload -> 'funds', '[]')) as f (id uuid, name text, category text);

  insert into public.mc_transactions (id, user_id, type, date, amount, day_number, fund_id, nav, units, note, created_at)
  select t.id, uid, t.type, t.date, t.amount, t.day_number, t.fund_id, t.nav, t.units, coalesce(t.note, ''), coalesce(t.created_at, now())
  from jsonb_to_recordset(coalesce(payload -> 'transactions', '[]')) as t (
    id uuid, type text, date date, amount numeric, day_number smallint, fund_id uuid,
    nav numeric, units numeric, note text, created_at timestamptz
  );

  insert into public.mc_nav_entries (id, user_id, fund_id, date, nav)
  select n.id, uid, n.fund_id, n.date, n.nav
  from jsonb_to_recordset(coalesce(payload -> 'navs', '[]')) as n (id uuid, fund_id uuid, date date, nav numeric);
end;
$$;

revoke all on function public.mc_replace_all(jsonb) from public, anon;
grant execute on function public.mc_replace_all(jsonb) to authenticated;
