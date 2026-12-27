-- The place on the published pay scale: {rank, level, step} or null. The app adds the annual increments by itself.
alter table public.salaries add column position jsonb check (jsonb_typeof(position) = 'object');
