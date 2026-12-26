-- The salary with its parts, one row for each update. A cycle uses the latest row that starts in it or
-- before it, so an update never changes earlier cycles. settings.net_salary is no longer read by the app.
create table public.salaries (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- year*12 + month (1-12) of the first payday with this salary
  from_cycle integer not null,
  reason text not null default 'other' check (reason in ('first', 'increment', 'promotion', 'allowance', 'other')),
  basic numeric(12,2) not null check (basic >= 0),
  -- when the basic salary is expected to change: {next: cycle, everyYears: number} or null
  review jsonb,
  -- allowances and deductions: [{name, kind, value, deduction, review}]
  items jsonb not null default '[]' check (jsonb_typeof(items) = 'array'),
  primary key (user_id, from_cycle)
);
alter table public.salaries enable row level security;
revoke all on public.salaries from anon, authenticated;
grant select, insert, update, delete on public.salaries to authenticated;
grant all on public.salaries to service_role;
create policy own_rows on public.salaries for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

insert into public.salaries (user_id, from_cycle, reason, basic)
select user_id, extract(year from current_date)::int * 12 + extract(month from current_date)::int
  - (case when extract(day from current_date) < payday then 1 else 0 end), 'first', net_salary
from public.settings where net_salary > 0;
