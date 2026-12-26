-- Categories become free text, so the user can add and rename them. 'tabby' and 'tamara' keep their meaning.
alter table public.commitments drop constraint commitments_category_check;
alter table public.commitments add constraint commitments_category_check check (length(category) between 1 and 100);

-- What the user added to a drop-down list, or hid from it. Values in use are listed without needing a row here.
create table public.list_options (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('provider', 'spendType', 'account', 'category')),
  value text not null check (length(value) between 1 and 100),
  hidden boolean not null default false,
  primary key (user_id, kind, value)
);
alter table public.list_options enable row level security;
revoke all on public.list_options from anon, authenticated;
grant select, insert, update, delete on public.list_options to authenticated;
grant all on public.list_options to service_role;
create policy own_rows on public.list_options for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Renames a list value everywhere it is used. Renaming to an existing value merges the two.
create function public.rename_option(p_kind text, p_old text, p_new text, p_hide_old boolean) returns void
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
revoke all on function public.rename_option(text, text, text, boolean) from public, anon;
grant execute on function public.rename_option(text, text, text, boolean) to authenticated;
