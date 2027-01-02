-- What shows in a bank message that an account is the user's own: the last digits of the account or of a card on it,
-- or the name a wallet has when money is added to it.
create table public.account_keys (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  key text not null check (length(key) between 1 and 100),
  account text not null check (length(account) between 1 and 100),
  primary key (user_id, key)
);
alter table public.account_keys enable row level security;
revoke all on public.account_keys from anon, authenticated;
grant select, insert, update, delete on public.account_keys to authenticated;
grant all on public.account_keys to service_role;
create policy own_rows on public.account_keys for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- A reset deletes the accounts' cards too.
create or replace function public.reset_data() returns void
language plpgsql security invoker set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
  delete from public.payments where user_id = uid;
  delete from public.commitments where user_id = uid;
  delete from public.daily_expenses where user_id = uid;
  delete from public.budgets where user_id = uid;
  delete from public.sms_messages where user_id = uid;
  delete from public.merchant_rules where user_id = uid;
  delete from public.list_options where user_id = uid;
  delete from public.account_keys where user_id = uid;
end $$;

-- Renaming an account reaches its cards and the choice of the main account.
create or replace function public.rename_option(p_kind text, p_old text, p_new text, p_hide_old boolean) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  col text := case p_kind when 'provider' then 'provider' when 'spendType' then 'spend_type'
    when 'account' then 'account' when 'category' then 'category' when 'payGroup' then 'pay_group' end;
begin
  if uid is null or col is null or p_old = '' or p_new = '' or p_new = p_old
    or (p_kind = 'category' and (p_old in ('tabby', 'tamara') or p_new in ('tabby', 'tamara'))) then
    raise exception 'invalid rename';
  end if;
  execute format('update public.commitments set %1$I = $1 where user_id = $2 and %1$I = $3', col) using p_new, uid, p_old;

  if p_kind = 'account' then
    update public.daily_expenses set method = p_new where user_id = uid and method = p_old;
    update public.account_keys set account = p_new where user_id = uid and account = p_old;
    update public.settings set main_account = p_new where user_id = uid and main_account = p_old;
  end if;
  if p_kind = 'spendType' then
    update public.daily_expenses set spend_type = p_new where user_id = uid and spend_type = p_old;
    update public.merchant_rules set spend_type = p_new where user_id = uid and spend_type = p_old;
    insert into public.budgets as b (user_id, spend_type, monthly_amount)
      select uid, p_new, o.monthly_amount from public.budgets o where o.user_id = uid and o.spend_type = p_old
      on conflict (user_id, spend_type) do update set monthly_amount = b.monthly_amount + excluded.monthly_amount;
    delete from public.budgets where user_id = uid and spend_type = p_old;
  end if;

  if p_kind <> 'payGroup' then
    delete from public.list_options where user_id = uid and kind = p_kind and value = p_old;
    if p_hide_old then
      insert into public.list_options (user_id, kind, value, hidden) values (uid, p_kind, p_old, true);
    end if;
    insert into public.list_options (user_id, kind, value) values (uid, p_kind, p_new)
      on conflict (user_id, kind, value) do update set hidden = false;
  end if;
end $$;
