-- The first step of the employee's level on the pay scale. Some allowances are a percentage of it and not of
-- the current basic salary, so they stay the same after an annual increment. null = not used.
alter table public.salaries add column grade numeric(12,2) check (grade >= 0);
