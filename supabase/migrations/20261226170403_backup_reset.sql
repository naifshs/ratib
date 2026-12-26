-- Deletes everything the user entered. Salary, payday, language and the shortcut's token stay.
create function public.reset_data() returns void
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
end $$;
revoke all on function public.reset_data() from public, anon;
grant execute on function public.reset_data() to authenticated;

-- Expenses now keep an account too (their payment method), so renaming one reaches them.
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
