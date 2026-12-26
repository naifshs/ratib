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

-- User B sees and changes nothing of A's
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
do $$
declare t text;
begin
  foreach t in array array['settings', 'commitments', 'payments', 'sms_messages', 'daily_expenses',
    'budgets', 'merchant_rules', 'ingest_tokens', 'list_options'] loop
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
do $$ begin
  if (select array_agg(spend_type || monthly_amount) from budgets) <> array['car150.00']
    or (select spend_type from daily_expenses) <> 'other' or (select spend_type from merchant_rules) <> 'car'
    or not (select hidden from list_options where kind = 'spendType' and value = 'fuel')
    or (select count(*) from commitments where category = 'My loans') <> 1 then
    raise exception 'rename_option went wrong';
  end if;
end $$;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
do $$ begin
  if (select spend_type || monthly_amount from budgets) <> 'fuel7.00' then raise exception 'renamed another user''s rows'; end if;
end $$;
select 'RLS tests passed' as result;
