-- The account the salary arrives in. Money for commitments paid from other accounts has to be transferred. '' = the most used one.
alter table public.settings add column main_account text not null default '';
