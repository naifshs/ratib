-- Ratib schema. Structure only: personal data must never be added to migrations.

create table public.settings (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  -- 28 at most, so that every month has a payday
  payday smallint not null default 27 check (payday between 1 and 28),
  net_salary numeric(12,2) not null default 0 check (net_salary >= 0),
  savings_target_pct numeric(5,2) not null default 10 check (savings_target_pct between 0 and 100),
  language text not null default 'ar' check (language in ('ar', 'en')),
  digits text not null default 'latn' check (digits in ('latn', 'arab'))
);

create table public.commitments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(name) between 1 and 200),
  category text not null check (category in ('savings', 'family', 'loan', 'housing', 'bill', 'subscription',
    'installment_purchase', 'tabby', 'tamara', 'other')),
  provider text not null default '',
  spend_type text not null default 'other',
  frequency text not null check (frequency in ('monthly', 'bimonthly', 'quarterly', 'semiannual', 'annual', 'one_time')),
  amount numeric(12,2) not null check (amount >= 0),
  installments integer check (installments between 1 and 1200),
  first_due_date date not null,
  auto_debit boolean not null default false,
  account text not null default '',
  pay_group text not null default '',
  notes text not null default '',
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  check (frequency <> 'one_time' or installments = 1),
  -- target of the composite foreign key below
  unique (user_id, id)
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  commitment_id uuid not null,
  -- year*12 + month (1-12) of the cycle's payday
  cycle_index integer not null,
  paid_at date not null default current_date,
  actual_amount numeric(12,2) not null check (actual_amount >= 0),
  unique (commitment_id, cycle_index),
  -- a payment can only belong to a commitment of the same user
  foreign key (user_id, commitment_id) references public.commitments (user_id, id) on delete cascade
);
create index payments_user_cycle on public.payments (user_id, cycle_index);
create index payments_user_commitment on public.payments (user_id, commitment_id);

create table public.sms_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  received_at timestamptz not null default now(),
  sender text not null default '',
  redacted_text text not null,
  kind text not null default 'unknown' check (kind in ('purchase', 'bill_payment', 'transfer_out', 'transfer_in',
    'refund', 'declined', 'unknown')),
  amount numeric(12,2),
  currency text,
  merchant text,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'ignored')),
  content_hash text not null,
  unique (user_id, id)
);
create index sms_messages_user_received on public.sms_messages (user_id, received_at desc);
create index sms_messages_user_hash on public.sms_messages (user_id, content_hash);

create table public.daily_expenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date date not null,
  description text not null default '',
  spend_type text not null default 'other',
  -- negative = refund
  amount numeric(12,2) not null,
  method text not null default '',
  sms_id uuid unique,
  foreign key (user_id, sms_id) references public.sms_messages (user_id, id) on delete set null (sms_id)
);
create index daily_expenses_user_date on public.daily_expenses (user_id, date);
create index daily_expenses_user_sms on public.daily_expenses (user_id, sms_id);

create table public.budgets (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  spend_type text not null,
  monthly_amount numeric(12,2) not null check (monthly_amount >= 0),
  primary key (user_id, spend_type)
);

create table public.merchant_rules (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  merchant_pattern text not null,
  spend_type text not null,
  primary key (user_id, merchant_pattern)
);

create table public.ingest_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
create index ingest_tokens_user on public.ingest_tokens (user_id);

-- Every table: signed-in users reach their own rows only; anon reaches nothing.
do $$
declare t text;
begin
  foreach t in array array['settings', 'commitments', 'payments', 'sms_messages', 'daily_expenses',
    'budgets', 'merchant_rules', 'ingest_tokens']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('create policy own_rows on public.%I for all to authenticated
      using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
  end loop;
end $$;

-- Moving payday can move a due date into the neighbouring cycle, so recorded payments
-- must move with it or they would show up against the wrong month.
create function public.set_payday(new_payday integer) returns void
language plpgsql security invoker set search_path = '' as $$
declare old_payday integer;
begin
  select payday into old_payday from public.settings where user_id = auth.uid() for update;
  if not found then
    insert into public.settings (user_id, payday) values (auth.uid(), new_payday);
    return;
  end if;
  update public.settings set payday = new_payday where user_id = auth.uid();
  -- Two steps, because cycle_index is unique per commitment and rows would collide on the way.
  update public.payments p
  set cycle_index = p.cycle_index + 1000000
    + (case when extract(day from c.first_due_date) < old_payday then 1 else 0 end)
    - (case when extract(day from c.first_due_date) < new_payday then 1 else 0 end)
  from public.commitments c
  where c.id = p.commitment_id and p.user_id = auth.uid();
  update public.payments set cycle_index = cycle_index - 1000000
  where user_id = auth.uid() and cycle_index > 500000;
end $$;
revoke all on function public.set_payday(integer) from public, anon;
grant execute on function public.set_payday(integer) to authenticated;
