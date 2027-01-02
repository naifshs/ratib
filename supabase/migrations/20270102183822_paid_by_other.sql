-- A commitment the user pays with money someone else sends. It is due like any other, but takes nothing out of the salary.
alter table public.commitments add column paid_by_other boolean not null default false;
