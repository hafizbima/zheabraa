-- Zheabraa: Optional additive security, integrity & performance hardening migration.
-- LOCAL REPOSITORY ARTIFACT ONLY — DO NOT RUN ON PRODUCTION WITHOUT:
--   1. Passing supabase/preflight-audit-hardening.sql
--   2. Taking a fresh verified backup (scripts/backup-supabase.ps1 or export snapshot)
--   3. Quiet maintenance window and explicit approval from Commander
--
-- Additive and non-destructive: preserves all existing rows and balances.

begin;
set local lock_timeout = '5s';

-- 1. Performance indexes for RLS lookups, wallet balance scans, and category aggregations.
create index if not exists idx_transactions_wallet on public.transactions (user_id, wallet_id);
create index if not exists idx_transactions_to_wallet on public.transactions (user_id, to_wallet_id);
create index if not exists idx_transactions_month_category on public.transactions (user_id, month_id, category_id);
create index if not exists idx_transactions_month_goal on public.transactions (user_id, month_id, goal_type) where goal_type is not null;

-- 2. Non-negative and domain CHECK constraints (NOT VALID first so legacy rows never block migration;
--    validate separately once preflight confirms zero violations).
do $constraints$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.categories'::regclass and conname = 'categories_amounts_non_negative') then
    alter table public.categories add constraint categories_amounts_non_negative
      check (budget_amount >= 0 and goal_amount >= 0 and saved_amount >= 0) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.transactions'::regclass and conname = 'transactions_amount_non_negative') then
    alter table public.transactions add constraint transactions_amount_non_negative
      check (amount >= 0) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.transactions'::regclass and conname = 'transactions_type_valid') then
    alter table public.transactions add constraint transactions_type_valid
      check (type in ('expense', 'income', 'refund', 'transfer')) not valid;
  end if;
end;
$constraints$;

-- 3. Server-side immutability trigger for savings transactions.
--    Blocks direct PostgREST UPDATE/DELETE on rows where goal_type IS NOT NULL.
--    Authorized atomic reset sets session-local GUC `zheabraa.allow_goal_mutation = 'on'`.
create or replace function public.zheabraa_guard_goal_transaction()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if coalesce(pg_catalog.current_setting('zheabraa.allow_goal_mutation', true), '') = 'on' then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_op = 'DELETE' and old.goal_type is not null then
    raise exception 'Transaksi tabungan tidak dapat dihapus langsung. Gunakan setoran atau penarikan koreksi.';
  end if;

  if tg_op = 'UPDATE' and (old.goal_type is not null or new.goal_type is not null) then
    -- Allow restore backup RPC (which sets zheabraa.allow_goal_mutation = 'on') or refuse direct edits.
    if old.amount is distinct from new.amount
      or old.category_id is distinct from new.category_id
      or old.wallet_id is distinct from new.wallet_id
      or old.month_id is distinct from new.month_id
      or old.type is distinct from new.type
      or old.goal_type is distinct from new.goal_type
      or old.from_saved_amount is distinct from new.from_saved_amount
      or old.from_virtual_saved_amount is distinct from new.from_virtual_saved_amount then
      raise exception 'Transaksi tabungan tidak dapat diubah langsung. Gunakan setoran atau penarikan koreksi.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_guard_goal_transaction on public.transactions;
create trigger trg_guard_goal_transaction
  before update or delete on public.transactions
  for each row execute function public.zheabraa_guard_goal_transaction();

-- 4. Atomic user-scoped reset RPC so partial deletion cannot leave an account half-wiped.
create or replace function public.zheabraa_reset_all()
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'Authentication required';
  end if;
  perform pg_catalog.set_config('zheabraa.allow_goal_mutation', 'on', true);
  delete from public.transactions where user_id = v_user;
  delete from public.categories where user_id = v_user;
  delete from public.recurring_templates where user_id = v_user;
  delete from public.budget_templates where user_id = v_user;
  delete from public.months where user_id = v_user;
  delete from public.wallets where user_id = v_user;
end;
$$;

revoke all on function public.zheabraa_reset_all() from public, anon;
grant execute on function public.zheabraa_reset_all() to authenticated;

-- 5. Hardened backup restore RPC: validates JSON array shapes and allows goal upsert inside transaction.
create or replace function public.zheabraa_restore_backup(p_data jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'Authentication required';
  end if;
  if p_data is null or pg_catalog.jsonb_typeof(p_data) <> 'object' then
    raise exception 'Format backup tidak valid';
  end if;
  if coalesce(pg_catalog.jsonb_typeof(p_data->'wallets'), 'null') not in ('array', 'null')
    or coalesce(pg_catalog.jsonb_typeof(p_data->'months'), 'null') not in ('array', 'null')
    or coalesce(pg_catalog.jsonb_typeof(p_data->'categories'), 'null') not in ('array', 'null')
    or coalesce(pg_catalog.jsonb_typeof(p_data->'transactions'), 'null') not in ('array', 'null')
    or coalesce(pg_catalog.jsonb_typeof(p_data->'templates'), 'null') not in ('array', 'null')
    or coalesce(pg_catalog.jsonb_typeof(p_data->'budgetTemplates'), 'null') not in ('array', 'null') then
    raise exception 'Struktur koleksi backup tidak valid';
  end if;

  perform pg_catalog.set_config('zheabraa.allow_goal_mutation', 'on', true);

  insert into public.wallets(id,user_id,name,color,opening_balance,sort_order,deleted)
  select id,v_user,name,color,opening_balance,sort_order,false from jsonb_to_recordset(coalesce(p_data->'wallets', '[]'::jsonb)) as r(id text,name text,color text,opening_balance integer,sort_order integer)
  on conflict(id,user_id) do update set name=excluded.name,color=excluded.color,opening_balance=excluded.opening_balance,sort_order=excluded.sort_order,deleted=false;

  insert into public.months(id,user_id,label,carry_over,carry_over_wallet_id,incomes,note,created_at)
  select id,v_user,label,carry_over,carry_over_wallet_id,incomes,note,created_at from jsonb_to_recordset(coalesce(p_data->'months', '[]'::jsonb)) as r(id text,label text,carry_over integer,carry_over_wallet_id text,incomes jsonb,note text,created_at bigint)
  on conflict(id,user_id) do update set label=excluded.label,carry_over=excluded.carry_over,carry_over_wallet_id=excluded.carry_over_wallet_id,incomes=excluded.incomes,note=excluded.note,created_at=excluded.created_at;

  insert into public.categories(id,user_id,month_id,name,key,budget_amount,goal_amount,saved_amount,virtual_saved_amount,goal_deadline,color,sort_order,wallet_id,pocket_type)
  select id,v_user,month_id,name,key,budget_amount,goal_amount,saved_amount,virtual_saved_amount,goal_deadline,color,sort_order,wallet_id,pocket_type from jsonb_to_recordset(coalesce(p_data->'categories', '[]'::jsonb)) as r(id text,month_id text,name text,key text,budget_amount integer,goal_amount integer,saved_amount integer,virtual_saved_amount integer,goal_deadline text,color text,sort_order integer,wallet_id text,pocket_type text)
  on conflict(id,user_id) do update set month_id=excluded.month_id,name=excluded.name,key=excluded.key,budget_amount=excluded.budget_amount,goal_amount=excluded.goal_amount,saved_amount=excluded.saved_amount,virtual_saved_amount=excluded.virtual_saved_amount,goal_deadline=excluded.goal_deadline,color=excluded.color,sort_order=excluded.sort_order,wallet_id=excluded.wallet_id,pocket_type=excluded.pocket_type;

  insert into public.transactions(id,user_id,month_id,date,amount,type,category_id,wallet_id,to_wallet_id,recurring_template_id,description,created_at,goal_type,from_saved_amount,from_virtual_saved_amount)
  select id,v_user,month_id,date,amount,type,category_id,wallet_id,to_wallet_id,recurring_template_id,description,created_at,goal_type,from_saved_amount,from_virtual_saved_amount from jsonb_to_recordset(coalesce(p_data->'transactions', '[]'::jsonb)) as r(id text,month_id text,date text,amount integer,type text,category_id text,wallet_id text,to_wallet_id text,recurring_template_id text,description text,created_at bigint,goal_type text,from_saved_amount integer,from_virtual_saved_amount integer)
  on conflict(id,user_id) do update set month_id=excluded.month_id,date=excluded.date,amount=excluded.amount,type=excluded.type,category_id=excluded.category_id,wallet_id=excluded.wallet_id,to_wallet_id=excluded.to_wallet_id,recurring_template_id=excluded.recurring_template_id,description=excluded.description,created_at=excluded.created_at,goal_type=excluded.goal_type,from_saved_amount=excluded.from_saved_amount,from_virtual_saved_amount=excluded.from_virtual_saved_amount;

  insert into public.recurring_templates(id,user_id,day_of_month,type,amount,category_id,wallet_id,to_wallet_id,description,active,skip_months,created_at)
  select id,v_user,day_of_month,type,amount,category_id,wallet_id,to_wallet_id,description,active,skip_months,created_at from jsonb_to_recordset(coalesce(p_data->'templates', '[]'::jsonb)) as r(id text,day_of_month integer,type text,amount integer,category_id text,wallet_id text,to_wallet_id text,description text,active boolean,skip_months jsonb,created_at bigint)
  on conflict(id,user_id) do update set day_of_month=excluded.day_of_month,type=excluded.type,amount=excluded.amount,category_id=excluded.category_id,wallet_id=excluded.wallet_id,to_wallet_id=excluded.to_wallet_id,description=excluded.description,active=excluded.active,skip_months=excluded.skip_months,created_at=excluded.created_at;

  insert into public.budget_templates(id,user_id,name,categories,created_at)
  select id,v_user,name,categories,created_at from jsonb_to_recordset(coalesce(p_data->'budgetTemplates', '[]'::jsonb)) as r(id text,name text,categories jsonb,created_at bigint)
  on conflict(id,user_id) do update set name=excluded.name,categories=excluded.categories,created_at=excluded.created_at;
end;
$$;

revoke all on function public.zheabraa_restore_backup(jsonb) from public, anon;
grant execute on function public.zheabraa_restore_backup(jsonb) to authenticated;

commit;
