-- STUDYSPACE Phase 3: AI output and credits
--
-- Additive only: nothing from 0001 or 0002 is dropped or rewritten.

-- ---------------------------------------------------------------------------
-- AI output: summaries, quizzes, worked examples and text reviews.
-- Kept apart from documents, so an original is never touched by the AI.
-- ---------------------------------------------------------------------------
create table public.ai_outputs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- Null for a text review, which is about text the student typed.
  document_id uuid,
  kind text not null check (kind in ('summary','quiz','examples','review')),
  title text not null default '',
  content jsonb not null check (octet_length(content::text) < 400000),
  model text not null default '',
  language text not null default '',
  created_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (document_id, user_id) references public.documents (id, user_id) on delete cascade
);
create index ai_outputs_user_document on public.ai_outputs (user_id, document_id, created_at desc);

alter table public.ai_outputs enable row level security;
create policy "own rows" on public.ai_outputs for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, delete on public.ai_outputs to authenticated;

-- ---------------------------------------------------------------------------
-- Credits. Every AI action costs credits. A student can read their balance
-- but cannot write it: the only ways to change it are the functions below.
-- ---------------------------------------------------------------------------
create table public.credit_accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- Refilled to the plan's allowance at the start of each month; unused ones expire.
  monthly_balance int not null check (monthly_balance >= 0),
  -- Bought credits. They do not expire and are used after the monthly ones.
  extra_balance int not null default 0 check (extra_balance >= 0),
  period_start date not null,
  updated_at timestamptz not null default now()
);

create table public.credit_ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Negative: spent. Positive: granted or bought.
  amount int not null,
  action text not null,
  created_at timestamptz not null default now()
);
create index credit_ledger_user on public.credit_ledger (user_id, created_at desc);

alter table public.credit_accounts enable row level security;
alter table public.credit_ledger enable row level security;
create policy "read own balance" on public.credit_accounts for select to authenticated
  using (user_id = (select auth.uid()));
create policy "read own history" on public.credit_ledger for select to authenticated
  using (user_id = (select auth.uid()));
-- Read-only on purpose: no insert, update or delete for students.
grant select on public.credit_accounts, public.credit_ledger to authenticated;

-- Monthly credits per plan. Keep in step with src/config/plans.ts.
create function public.plan_allowance(p_plan text) returns int
language sql immutable set search_path = '' as $$
  select case p_plan when 'premium' then 2500 when 'plus' then 600 else 30 end
$$;

-- Creates the account on first use and refills it when a new month has begun.
-- Internal: only the functions below call it.
create function public.credits_refresh(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_allowance int;
  v_month date := date_trunc('month', now() at time zone 'utc')::date;
begin
  select public.plan_allowance(coalesce((select plan from public.profiles where id = p_user), 'free')) into v_allowance;
  insert into public.credit_accounts (user_id, monthly_balance, period_start)
  values (p_user, v_allowance, v_month)
  on conflict (user_id) do update
    set monthly_balance = excluded.monthly_balance, period_start = excluded.period_start, updated_at = now()
    where public.credit_accounts.period_start < excluded.period_start;
end $$;
revoke all on function public.credits_refresh(uuid) from public, anon, authenticated;

create function public.my_credits()
returns table (plan text, monthly int, extra int, allowance int, renews_on date)
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'not signed in'; end if;
  perform public.credits_refresh(v_user);
  return query
    select coalesce(p.plan, 'free'), a.monthly_balance, a.extra_balance,
           public.plan_allowance(coalesce(p.plan, 'free')),
           (a.period_start + interval '1 month')::date
    from public.credit_accounts a
    left join public.profiles p on p.id = a.user_id
    where a.user_id = v_user;
end $$;
revoke all on function public.my_credits() from public, anon;
grant execute on function public.my_credits() to authenticated;

-- Takes credits from the caller's own balance, monthly ones first.
-- Fails with 'insufficient_credits' and changes nothing if there are too few.
create function public.spend_credits(p_amount int, p_action text) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_monthly int;
  v_extra int;
  v_from_monthly int;
begin
  if v_user is null then raise exception 'not signed in'; end if;
  if p_amount is null or p_amount < 1 or p_amount > 50 then raise exception 'invalid amount'; end if;
  perform public.credits_refresh(v_user);
  select monthly_balance, extra_balance into v_monthly, v_extra
    from public.credit_accounts where user_id = v_user for update;
  if v_monthly + v_extra < p_amount then raise exception 'insufficient_credits'; end if;
  v_from_monthly := least(v_monthly, p_amount);
  update public.credit_accounts
    set monthly_balance = v_monthly - v_from_monthly,
        extra_balance = v_extra - (p_amount - v_from_monthly),
        updated_at = now()
    where user_id = v_user;
  insert into public.credit_ledger (user_id, amount, action) values (v_user, -p_amount, left(p_action, 60));
  return v_monthly + v_extra - p_amount;
end $$;
revoke all on function public.spend_credits(int, text) from public, anon;
grant execute on function public.spend_credits(int, text) to authenticated;
