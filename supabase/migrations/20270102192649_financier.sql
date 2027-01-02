-- Who is paid (a bank, a company, Tabby, Tamara) is kept apart from the shop or service something was bought from.
-- Until now the provider was the shop for Tabby and Tamara, and who is paid for everything else.
alter table public.commitments add column financier text not null default '';
update public.commitments set
  financier = case when category in ('tabby', 'tamara') then category else provider end,
  provider = case when category in ('tabby', 'tamara') then provider else '' end;

alter table public.list_options drop constraint list_options_kind_check;
alter table public.list_options add constraint list_options_kind_check
  check (kind in ('financier', 'provider', 'spendType', 'account', 'category'));
update public.list_options o set kind = 'financier' where kind = 'provider'
  and exists (select 1 from public.commitments c where c.user_id = o.user_id and c.financier = o.value)
  and not exists (select 1 from public.commitments c where c.user_id = o.user_id and c.provider = o.value);

create or replace function public.rename_option(p_kind text, p_old text, p_new text, p_hide_old boolean) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  col text := case p_kind when 'financier' then 'financier' when 'provider' then 'provider' when 'spendType' then 'spend_type'
    when 'account' then 'account' when 'category' then 'category' when 'payGroup' then 'pay_group' end;
begin
  if uid is null or col is null or p_old = '' or p_new = '' or p_new = p_old
    or (p_kind in ('category', 'financier') and (p_old in ('tabby', 'tamara') or p_new in ('tabby', 'tamara'))) then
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
