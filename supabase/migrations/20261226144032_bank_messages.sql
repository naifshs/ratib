alter table public.settings add column auto_confirm boolean not null default false;
-- The transaction's own date, when the message states one clearly
alter table public.sms_messages add column occurred_on date;

-- Which message a payment came from, so that the message can be taken back
alter table public.payments add column sms_id uuid,
  add foreign key (user_id, sms_id) references public.sms_messages (user_id, id) on delete set null (sms_id);
create index payments_user_sms on public.payments (user_id, sms_id);

-- Rate limit: messages in the current one-minute window
alter table public.ingest_tokens
  add column window_start timestamptz not null default now(),
  add column window_count integer not null default 0;

-- The only thing an ingest token can do. Called by the ingest-sms function, never by the app.
-- p_message is null for a connection test or a rejected code: the visit is recorded and nothing is stored.
create function public.ingest_sms(p_token_hash text, p_message jsonb default null) returns text
language plpgsql security invoker set search_path = '' as $$
declare
  tok public.ingest_tokens;
  m public.sms_messages;
begin
  -- The lock makes simultaneous messages wait for each other, so that a duplicate is always seen.
  select * into tok from public.ingest_tokens where token_hash = p_token_hash and revoked_at is null for update;
  if not found then return 'bad_token'; end if;

  if tok.window_start < clock_timestamp() - interval '1 minute' then
    tok.window_start := clock_timestamp();
    tok.window_count := 0;
  end if;
  if tok.window_count >= 30 or (select count(*) from public.sms_messages s
    where s.user_id = tok.user_id and s.received_at > now() - interval '1 day') >= 300 then
    return 'rate_limited';
  end if;
  update public.ingest_tokens
  set window_start = tok.window_start, window_count = tok.window_count + 1, last_used_at = clock_timestamp()
  where id = tok.id;
  if p_message is null then return 'ok'; end if;

  m := jsonb_populate_record(null::public.sms_messages, p_message);
  if exists (select from public.sms_messages s where s.user_id = tok.user_id and s.content_hash = m.content_hash
    and s.received_at between m.received_at - interval '2 minutes' and m.received_at + interval '2 minutes') then
    return 'duplicate';
  end if;
  insert into public.sms_messages
    (user_id, received_at, sender, redacted_text, kind, amount, currency, merchant, occurred_on, content_hash, status)
  values (tok.user_id, m.received_at, m.sender, m.redacted_text, m.kind, m.amount, m.currency, m.merchant, m.occurred_on,
    m.content_hash, case when m.kind = 'declined' then 'ignored' else 'pending' end);
  return 'saved';
end $$;
revoke all on function public.ingest_sms(text, jsonb) from public, anon, authenticated;
grant execute on function public.ingest_sms(text, jsonb) to service_role;

-- Confirms a pending message together with what it records, all or nothing.
create function public.confirm_sms(p_id uuid, p_expense jsonb default null, p_payments jsonb default '[]',
  p_merchant text default null, p_spend_type text default null) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  update public.sms_messages set status = 'confirmed' where id = p_id and user_id = auth.uid() and status = 'pending';
  if not found then raise exception 'the message is not pending'; end if;

  if p_expense is not null then
    insert into public.daily_expenses (id, date, description, spend_type, amount, method, sms_id)
    select e.id, e.date, e.description, e.spend_type, e.amount, e.method, p_id
    from jsonb_populate_record(null::public.daily_expenses, p_expense) e;
  end if;
  insert into public.payments (id, commitment_id, cycle_index, paid_at, actual_amount, sms_id)
  select p.id, p.commitment_id, p.cycle_index, p.paid_at, p.actual_amount, p_id
  from jsonb_populate_recordset(null::public.payments, p_payments) p
  -- Already recorded: the message must not count it again
  on conflict (commitment_id, cycle_index) do nothing;
  if p_merchant <> '' and p_spend_type <> '' then
    insert into public.merchant_rules (merchant_pattern, spend_type) values (p_merchant, p_spend_type)
    on conflict (user_id, merchant_pattern) do update set spend_type = excluded.spend_type;
  end if;
end $$;

-- Takes back what a message recorded and makes it pending again.
create function public.reopen_sms(p_id uuid) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  delete from public.daily_expenses where sms_id = p_id and user_id = auth.uid();
  delete from public.payments where sms_id = p_id and user_id = auth.uid();
  update public.sms_messages set status = 'pending' where id = p_id and user_id = auth.uid() and kind <> 'declined';
end $$;

revoke all on function public.confirm_sms(uuid, jsonb, jsonb, text, text), public.reopen_sms(uuid) from public, anon;
grant execute on function public.confirm_sms(uuid, jsonb, jsonb, text, text), public.reopen_sms(uuid) to authenticated;
