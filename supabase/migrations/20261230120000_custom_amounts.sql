-- Lets each challenge choose its first amount and daily increase. Existing challenges keep ₹10 and ₹10.
begin;

alter table public.mc_challenges
  add column start_amount numeric(14, 2) not null default 10 check (start_amount > 0 and start_amount <= 100000),
  add column increment    numeric(14, 2) not null default 10 check (increment >= 0 and increment <= 10000);

create or replace function public.mc_replace_all(payload jsonb)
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
    insert into public.mc_challenges (user_id, start_date, duration, start_amount, increment)
    values (uid, (payload #>> '{challenge,start_date}')::date, (payload #>> '{challenge,duration}')::smallint,
      coalesce((payload #>> '{challenge,start_amount}')::numeric, 10), coalesce((payload #>> '{challenge,increment}')::numeric, 10));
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

-- The reminder now gets the day's target from the plan. Its return columns change, so it is recreated.
drop function public.mc_reminders_due(text);
drop function public.mc_due_list();

create function public.mc_due_list()
returns table (user_id uuid, email text, local_date date, day_number int, day_target numeric, day_saved numeric, total_saved numeric)
language sql stable security definer set search_path = ''
as $$
  select r.user_id, u.email::text, l.d, l.d - c.start_date + 1,
    c.start_amount + (l.d - c.start_date) * c.increment,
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
returns table (user_id uuid, email text, local_date date, day_number int, day_target numeric, day_saved numeric, total_saved numeric)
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

commit;
