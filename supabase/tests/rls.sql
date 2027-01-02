-- Fictional data. Any failed check raises an error and stops the script.
insert into auth.users values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com');

create function pg_temp.fails(q text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then return; end;
  raise exception 'should have been refused: %', q;
end $$;
create function pg_temp.affects(q text, want bigint) returns void language plpgsql as $$
declare n bigint;
begin
  execute q; get diagnostics n = row_count;
  if n <> want then raise exception 'expected % rows, got %: %', want, n, q; end if;
end $$;

-- User A creates one row in every table
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into settings (net_salary) values (1000);
insert into commitments (id, name, category, frequency, amount, first_due_date) values
  ('10000000-0000-0000-0000-000000000001', 'Loan', 'loan', 'monthly', 100, '2026-01-26'),
  ('10000000-0000-0000-0000-000000000002', 'Rent', 'housing', 'monthly', 100, '2026-01-27');
insert into payments (commitment_id, cycle_index, actual_amount) values
  ('10000000-0000-0000-0000-000000000001', 24312, 100),
  ('10000000-0000-0000-0000-000000000001', 24313, 100),
  ('10000000-0000-0000-0000-000000000002', 24313, 100);
insert into sms_messages (id, redacted_text, content_hash) values ('20000000-0000-0000-0000-000000000001', 'x', 'h');
insert into daily_expenses (date, amount, sms_id) values ('2026-01-01', 5, '20000000-0000-0000-0000-000000000001');
insert into budgets values (default, 'fuel', 100);
insert into merchant_rules values (default, 'shop', 'fuel');
insert into ingest_tokens (token_hash) values ('hash');
insert into list_options (kind, value) values ('provider', 'Shop');
insert into salaries (from_cycle, basic) values (24323, 1000);
insert into account_keys (key, account) values ('1234', 'Card');
update settings set main_account = 'Card';

-- User B sees and changes nothing of A's
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
do $$
declare t text;
begin
  foreach t in array array['settings', 'commitments', 'payments', 'sms_messages', 'daily_expenses',
    'budgets', 'merchant_rules', 'ingest_tokens', 'list_options', 'salaries', 'account_keys'] loop
    perform pg_temp.affects(format('select * from public.%I', t), 0);
    perform pg_temp.affects(format('update public.%I set user_id = user_id', t), 0);
    perform pg_temp.affects(format('delete from public.%I', t), 0);
  end loop;
end $$;
select pg_temp.fails($$insert into budgets values ('00000000-0000-0000-0000-00000000000a', 'x', 1)$$);
select pg_temp.fails($$insert into payments (commitment_id, cycle_index, actual_amount)
  values ('10000000-0000-0000-0000-000000000001', 1, 1)$$);

-- Signed-out visitors are refused outright
reset request.jwt.claim.sub;
set role anon;
select pg_temp.fails('select * from commitments');
select pg_temp.fails('select * from salaries');
select pg_temp.fails('select public.set_payday(1)');
select pg_temp.fails($$select public.rename_option('provider', 'a', 'b', false)$$);

-- Every public table has RLS on
reset role;
do $$ begin
  if exists (select from pg_tables where schemaname = 'public' and not rowsecurity) then
    raise exception 'a table has no RLS';
  end if;
end $$;

-- Changing payday moves only the payments whose due day changes cycle
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select public.set_payday(26);
do $$ begin
  if (select array_agg(cycle_index order by commitment_id, cycle_index) from payments) <> array[24313, 24314, 24313] then
    raise exception 'set_payday moved payments wrongly';
  end if;
end $$;

-- Renaming a spend type merges its budget and hides the old name; another user's rows stay as they are
insert into budgets values (default, 'car', 50);
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
insert into budgets values (default, 'fuel', 7);
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select public.rename_option('spendType', 'fuel', 'car', true);
select public.rename_option('category', 'loan', 'My loans', false);
select pg_temp.fails($$select public.rename_option('category', 'My loans', 'tabby', false)$$);
update commitments set financier = 'Bank', provider = 'Bank' where category = 'My loans';
select public.rename_option('financier', 'Bank', 'New bank', false);
select pg_temp.fails($$select public.rename_option('financier', 'New bank', 'tabby', false)$$);
select pg_temp.fails($$select public.rename_option('financier', 'tamara', 'New bank', false)$$);
do $$ begin
  if (select array_agg(spend_type || monthly_amount) from budgets) <> array['car150.00']
    or (select spend_type from daily_expenses) <> 'other' or (select spend_type from merchant_rules) <> 'car'
    or not (select hidden from list_options where kind = 'spendType' and value = 'fuel')
    or (select count(*) from commitments where category = 'My loans' and financier = 'New bank' and provider = 'Bank') <> 1 then
    raise exception 'rename_option went wrong';
  end if;
end $$;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
do $$ begin
  if (select spend_type || monthly_amount from budgets) <> 'fuel7.00' then raise exception 'renamed another user''s rows'; end if;
end $$;

-- Bank messages: only the function's own role can store them, and only with a working token
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select pg_temp.fails($$select public.ingest_sms('hash')$$);
set role anon;
select pg_temp.fails($$select public.ingest_sms('hash')$$);
select pg_temp.fails($$select public.reopen_sms('20000000-0000-0000-0000-000000000001')$$);
set role service_role;
create function pg_temp.msg(h text, k text default 'purchase', at timestamptz default now()) returns jsonb language sql as $$
  select jsonb_build_object('received_at', at, 'sender', 'Bank', 'redacted_text', 'x', 'kind', k, 'amount', 25,
    'currency', 'SAR', 'merchant', 'Cafe', 'occurred_on', null, 'content_hash', h) $$;
create function pg_temp.gives(want text, token text, message jsonb default null) returns void language plpgsql as $$
declare got text := public.ingest_sms(token, message);
begin
  if got <> want then raise exception 'expected %, got %', want, got; end if;
end $$;
select pg_temp.gives('bad_token', 'wrong');
select pg_temp.gives('ok', 'hash');
select pg_temp.gives('saved', 'hash', pg_temp.msg('m1'));
select pg_temp.gives('duplicate', 'hash', pg_temp.msg('m1'));
select pg_temp.gives('duplicate', 'hash', pg_temp.msg('m1', at => now() + interval '100 seconds'));
select pg_temp.gives('saved', 'hash', pg_temp.msg('m1', at => now() - interval '3 minutes'));
select pg_temp.gives('saved', 'hash', pg_temp.msg('m2', 'declined'));
do $$ begin
  if exists (select from public.sms_messages where user_id <> '00000000-0000-0000-0000-00000000000a')
    or (select status from public.sms_messages where content_hash = 'm2') <> 'ignored'
    or (select last_used_at from public.ingest_tokens) is null then raise exception 'ingest_sms went wrong'; end if;
  -- 6 visits so far; the 31st within a minute is refused
  for i in 1..24 loop perform pg_temp.gives('ok', 'hash'); end loop;
  perform pg_temp.gives('rate_limited', 'hash');
  update public.ingest_tokens set window_start = now() - interval '2 minutes';
  perform pg_temp.gives('ok', 'hash');
end $$;

-- Another user cannot see, confirm or reopen A's messages, or revoke A's token
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select pg_temp.affects('select * from sms_messages', 0);
select pg_temp.fails($$select public.confirm_sms('20000000-0000-0000-0000-000000000001')$$);
select public.reopen_sms('20000000-0000-0000-0000-000000000001');
select pg_temp.affects('update ingest_tokens set revoked_at = now()', 0);

-- Confirming records everything once; reopening takes it all back
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select pg_temp.affects('select * from daily_expenses where sms_id is not null', 1);
select public.reopen_sms('20000000-0000-0000-0000-000000000001');
select pg_temp.affects('select * from daily_expenses', 0);
select public.confirm_sms('20000000-0000-0000-0000-000000000001',
  '{"id":"30000000-0000-0000-0000-000000000001","date":"2026-01-02","description":"Cafe","spend_type":"food","amount":25,"method":""}',
  '[{"id":"30000000-0000-0000-0000-000000000002","commitment_id":"10000000-0000-0000-0000-000000000001","cycle_index":24313,"paid_at":"2026-01-02","actual_amount":1},
    {"id":"30000000-0000-0000-0000-000000000003","commitment_id":"10000000-0000-0000-0000-000000000001","cycle_index":24400,"paid_at":"2026-01-02","actual_amount":90}]',
  'cafe', 'food');
select pg_temp.fails($$select public.confirm_sms('20000000-0000-0000-0000-000000000001')$$);
do $$ begin
  if (select count(*) from daily_expenses) <> 1 or (select spend_type from merchant_rules where merchant_pattern = 'cafe') <> 'food'
    or (select sum(actual_amount) from payments) <> 390 then raise exception 'confirm_sms went wrong'; end if;
end $$;
select public.reopen_sms('20000000-0000-0000-0000-000000000001');
select pg_temp.affects('select * from daily_expenses', 0);
select pg_temp.affects('select * from payments', 3);
select pg_temp.affects($$select * from sms_messages where status = 'pending'$$, 3);

-- A revoked token is refused
update ingest_tokens set revoked_at = now();
set role service_role;
select pg_temp.gives('bad_token', 'hash');
select pg_temp.gives('bad_token', 'hash', pg_temp.msg('m9'));

-- Renaming an account reaches the expenses paid with it
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into daily_expenses (date, amount, method) values ('2026-01-03', 9, 'Card');
select public.rename_option('account', 'Card', 'Bank card', false);
select pg_temp.affects($$select * from daily_expenses where method = 'Bank card'$$, 1);
select pg_temp.affects($$select * from account_keys where account = 'Bank card'$$, 1);
select pg_temp.affects($$select * from settings where main_account = 'Bank card'$$, 1);

-- A reset deletes the user's own entries, and keeps the settings, the salary and the token
set role anon;
select pg_temp.fails('select public.reset_data()');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select public.reset_data();
select pg_temp.affects('select * from budgets', 0);
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select pg_temp.affects('select * from commitments', 2);
select public.reset_data();
do $$
declare t text;
begin
  foreach t in array array['commitments', 'payments', 'sms_messages', 'daily_expenses', 'budgets', 'merchant_rules', 'list_options', 'account_keys'] loop
    perform pg_temp.affects(format('select * from public.%I', t), 0);
  end loop;
end $$;
select pg_temp.affects('select * from settings', 1);
select pg_temp.affects('select * from ingest_tokens', 1);
select pg_temp.affects('select * from salaries', 1);
select 'RLS tests passed' as result;
