begin;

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

create table public.mc_reminders (
  user_id       uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  enabled       boolean not null default true,
  send_at       time not null default '18:00',
  timezone      text not null default 'Asia/Kolkata'
                check (('2000-01-01 00:00+00'::timestamptz at time zone timezone) is not null),
  last_sent_on  date
);

create index mc_transactions_user_date_idx on public.mc_transactions (user_id, date);
create index mc_transactions_user_fund_idx on public.mc_transactions (user_id, fund_id);

alter table public.mc_challenges   enable row level security;
alter table public.mc_funds        enable row level security;
alter table public.mc_transactions enable row level security;
alter table public.mc_nav_entries  enable row level security;
alter table public.mc_reminders    enable row level security;

create policy "Own rows" on public.mc_challenges   for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Own rows" on public.mc_funds        for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Own rows" on public.mc_transactions for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Own rows" on public.mc_nav_entries  for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create policy "Own rows" on public.mc_reminders    for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on public.mc_challenges, public.mc_funds, public.mc_transactions, public.mc_nav_entries, public.mc_reminders
  from anon, authenticated;
grant select, insert, update, delete
  on public.mc_challenges, public.mc_funds, public.mc_transactions, public.mc_nav_entries to authenticated;
-- last_sent_on belongs to the schedule, so users can't write it.
grant select, delete on public.mc_reminders to authenticated;
grant insert (user_id, enabled, send_at, timezone), update (user_id, enabled, send_at, timezone)
  on public.mc_reminders to authenticated;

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

-- Daily email reminder ------------------------------------------------------
-- Every five minutes the schedule looks for people whose reminder time has just passed on a day
-- with nothing saved. Only then does it call the money-challenge-reminder Edge Function, which
-- sends the email. The two share a random token that never leaves the database and the call.

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'mc_cron_token',
  'Lets the schedule call the money-challenge reminder function');

create function public.mc_due_list()
returns table (user_id uuid, email text, local_date date, day_number int, day_saved numeric, total_saved numeric)
language sql stable security definer set search_path = ''
as $$
  select r.user_id, u.email::text, l.d, l.d - c.start_date + 1,
    coalesce((select sum(t.amount) from public.mc_transactions t
              where t.user_id = r.user_id and t.type = 'saving' and t.day_number = l.d - c.start_date + 1), 0),
    coalesce((select sum(t.amount) from public.mc_transactions t where t.user_id = r.user_id and t.type = 'saving'), 0)
  from public.mc_reminders r
  join public.mc_challenges c on c.user_id = r.user_id
  join auth.users u on u.id = r.user_id and u.email_confirmed_at is not null
  cross join lateral (select (now() at time zone r.timezone)::date as d, (now() at time zone r.timezone)::time as t) l
  where r.enabled
    and r.last_sent_on is distinct from l.d
    and l.t >= r.send_at and l.t - r.send_at < interval '1 hour'
    and l.d between c.start_date and c.start_date + c.duration - 1
    and not exists (select 1 from public.mc_transactions t
                    where t.user_id = r.user_id and t.type = 'saving' and t.date = l.d)
$$;
revoke all on function public.mc_due_list() from public, anon, authenticated, service_role;

create function public.mc_reminders_due(token text)
returns table (user_id uuid, email text, local_date date, day_number int, day_saved numeric, total_saved numeric)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if token is distinct from (select s.decrypted_secret from vault.decrypted_secrets s where s.name = 'mc_cron_token') then
    raise exception 'Not allowed';
  end if;
  return query select * from public.mc_due_list();
end;
$$;
revoke all on function public.mc_reminders_due(text) from public, anon, authenticated;
grant execute on function public.mc_reminders_due(text) to service_role;

create function public.mc_reminder_sent(uid uuid, sent_on date)
returns void language sql security definer set search_path = ''
as $$ update public.mc_reminders set last_sent_on = sent_on where user_id = uid $$;
revoke all on function public.mc_reminder_sent(uuid, date) from public, anon, authenticated;
grant execute on function public.mc_reminder_sent(uuid, date) to service_role;

-- Change this address if you use a different Supabase project.
select cron.schedule('money-challenge-reminders', '*/5 * * * *', $cron$
  select net.http_post(
    url := 'https://xxrrzeuwbeoviprjttou.supabase.co/functions/v1/money-challenge-reminder',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-token',
      (select decrypted_secret from vault.decrypted_secrets where name = 'mc_cron_token')),
    timeout_milliseconds := 20000)
  where exists (select 1 from public.mc_due_list())
$cron$);

commit;
