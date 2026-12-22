-- Apply before deploying the updated frontend. Additive; does not rewrite balances.
begin;
-- Single production database: fail rather than wait indefinitely for live writes.
set local lock_timeout = '5s';
lock table public.wallets, public.months, public.categories, public.transactions,
  public.recurring_templates, public.budget_templates in share row exclusive mode;

-- Preserve a transaction-local fingerprint of the original business data.
-- Exclude only the four intentionally added columns.
create temporary view zheabraa_migration_fingerprints as
select 'wallets' as table_name, count(*) as row_count,
  md5(coalesce(string_agg(md5(to_jsonb(w)::text), '' order by w.user_id, w.id), '')) as fingerprint
from public.wallets w
union all
select 'months', count(*), md5(coalesce(string_agg(md5(to_jsonb(m)::text), '' order by m.user_id, m.id), ''))
from public.months m
union all
select 'categories', count(*), md5(coalesce(string_agg(md5((to_jsonb(c) - array['wallet_id','pocket_type'])::text), '' order by c.user_id, c.id), ''))
from public.categories c
union all
select 'transactions', count(*), md5(coalesce(string_agg(md5((to_jsonb(t) - array['goal_type','from_saved_amount'])::text), '' order by t.user_id, t.id), ''))
from public.transactions t
union all
select 'recurring_templates', count(*), md5(coalesce(string_agg(md5(to_jsonb(r)::text), '' order by r.user_id, r.id), ''))
from public.recurring_templates r
union all
select 'budget_templates', count(*), md5(coalesce(string_agg(md5(to_jsonb(b)::text), '' order by b.user_id, b.id), ''))
from public.budget_templates b;

create temporary table zheabraa_migration_before on commit drop as
select * from pg_temp.zheabraa_migration_fingerprints;

alter table public.categories add column if not exists wallet_id text;
alter table public.categories add column if not exists pocket_type text;
alter table public.transactions add column if not exists goal_type text;
alter table public.transactions add column if not exists from_saved_amount integer;

-- Refuse new cross-month references without rewriting legacy records.
drop policy if exists "transactions_insert" on public.transactions;
create policy "transactions_insert" on public.transactions for insert with check (
  auth.uid() = user_id and exists (select 1 from public.months m where m.id = transactions.month_id and m.user_id = auth.uid())
  and (category_id is null or exists (select 1 from public.categories c where c.id = transactions.category_id and c.month_id = transactions.month_id and c.user_id = auth.uid()))
  and (wallet_id is null or exists (select 1 from public.wallets w where w.id = transactions.wallet_id and w.user_id = auth.uid()))
  and (to_wallet_id is null or exists (select 1 from public.wallets w where w.id = transactions.to_wallet_id and w.user_id = auth.uid()))
  and (type <> 'transfer' or (wallet_id is not null and to_wallet_id is not null and wallet_id <> to_wallet_id))
);
drop policy if exists "transactions_update" on public.transactions;
create policy "transactions_update" on public.transactions for update using (auth.uid() = user_id) with check (
  auth.uid() = user_id and exists (select 1 from public.months m where m.id = transactions.month_id and m.user_id = auth.uid())
  and (category_id is null or exists (select 1 from public.categories c where c.id = transactions.category_id and c.month_id = transactions.month_id and c.user_id = auth.uid()))
  and (wallet_id is null or exists (select 1 from public.wallets w where w.id = transactions.wallet_id and w.user_id = auth.uid()))
  and (to_wallet_id is null or exists (select 1 from public.wallets w where w.id = transactions.to_wallet_id and w.user_id = auth.uid()))
  and (type <> 'transfer' or (wallet_id is not null and to_wallet_id is not null and wallet_id <> to_wallet_id))
);
drop policy if exists "categories_insert" on public.categories;
create policy "categories_insert" on public.categories for insert with check (
  auth.uid() = user_id and exists (select 1 from public.months m where m.id = categories.month_id and m.user_id = auth.uid())
  and (wallet_id is null or exists (select 1 from public.wallets w where w.id = categories.wallet_id and w.user_id = auth.uid()))
);
drop policy if exists "categories_update" on public.categories;
create policy "categories_update" on public.categories for update using (auth.uid() = user_id) with check (
  auth.uid() = user_id and exists (select 1 from public.months m where m.id = categories.month_id and m.user_id = auth.uid())
  and (wallet_id is null or exists (select 1 from public.wallets w where w.id = categories.wallet_id and w.user_id = auth.uid()))
);

-- Explicitly preserve the historical classification. The old withdrawal split cannot
-- be reconstructed from a description, so leave from_saved_amount NULL for old rows.
update public.transactions set goal_type = case
  when description like '%[goal-deposit]%' or description like 'Menabung ke %' or description like 'Setor ke %' then 'deposit'
  when description like '%[goal-withdraw]%' or description like 'Pakai tabungan %' or description like 'Tarik tabungan %' then 'withdraw'
  else null end
where goal_type is null and (
  description like '%[goal-deposit]%' or description like 'Menabung ke %' or description like 'Setor ke %'
  or description like '%[goal-withdraw]%' or description like 'Pakai tabungan %' or description like 'Tarik tabungan %'
);

create or replace function public.zheabraa_save_goal(
  p_month text, p_id text, p_category text, p_wallet text,
  p_amount integer, p_kind text, p_date text, p_description text, p_created_at bigint
) returns void language plpgsql security invoker set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_cat public.categories%rowtype;
  v_used bigint;
  v_from_saved integer := 0;
  v_from_budget integer := 0;
begin
  if v_user is null or p_amount is null or p_amount <= 0 or p_kind is null
    or p_kind not in ('deposit', 'withdraw') or p_date is null
    or p_date !~ '^\d{4}-\d{2}-\d{2}$' or left(p_date, 7) <> p_month then
    raise exception 'Transaksi tabungan tidak valid';
  end if;
  perform p_date::date;
  if not exists (select 1 from public.wallets where id = p_wallet and user_id = v_user and not deleted) then
    raise exception 'Dompet tidak valid';
  end if;
  select * into v_cat from public.categories where id = p_category and user_id = v_user and month_id = p_month for update;
  if not found then raise exception 'Pocket tidak ditemukan'; end if;
  if exists (select 1 from public.transactions where id = p_id and user_id = v_user) then return; end if;

  if p_kind = 'withdraw' then
    select coalesce(sum(case when type = 'expense' then amount when type = 'refund' then -amount else 0 end), 0)
    into v_used from public.transactions
    where user_id = v_user and month_id = p_month and category_id = p_category and goal_type is null;
    v_from_saved := least(greatest(v_cat.saved_amount, 0), p_amount);
    v_from_budget := p_amount - v_from_saved;
    if v_from_budget > greatest(0, v_cat.budget_amount - greatest(0, v_used)) then
      raise exception 'Saldo tabungan tidak mencukupi';
    end if;
  end if;
  insert into public.transactions (id, user_id, month_id, date, amount, type, category_id, wallet_id, description, created_at, goal_type, from_saved_amount)
    values (p_id, v_user, p_month, p_date, p_amount, 'expense', p_category, p_wallet, coalesce(p_description, ''), p_created_at, p_kind, case when p_kind = 'withdraw' then v_from_saved else null end);
  update public.categories set
    saved_amount = saved_amount + case when p_kind = 'deposit' then p_amount else -v_from_saved end,
    budget_amount = budget_amount - v_from_budget,
    wallet_id = coalesce(wallet_id, p_wallet), pocket_type = 'saving'
    where id = p_category and user_id = v_user and month_id = p_month;
end;
$$;
revoke all on function public.zheabraa_save_goal(text,text,text,text,integer,text,text,text,bigint) from public, anon;
grant execute on function public.zheabraa_save_goal(text,text,text,text,integer,text,text,text,bigint) to authenticated;

-- Creating a month and all of its categories succeeds or fails together.
create or replace function public.zheabraa_create_month(p_month jsonb, p_categories jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare v_user uuid := auth.uid(); v_id text := p_month->>'id';
begin
  if v_user is null or v_id is null or v_id !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then raise exception 'Bulan tidak valid'; end if;
  insert into public.months(id,user_id,label,carry_over,incomes,note,created_at,carry_over_wallet_id)
  values (v_id,v_user,p_month->>'label',coalesce((p_month->>'carry_over')::integer,0),coalesce(p_month->'incomes','[]'),coalesce(p_month->>'note',''),coalesce((p_month->>'created_at')::bigint,0),p_month->>'carry_over_wallet_id')
  on conflict (id,user_id) do nothing;
  if not found then return; end if;
  insert into public.categories(id,user_id,month_id,name,key,budget_amount,goal_amount,saved_amount,goal_deadline,color,sort_order,wallet_id,pocket_type)
  select c.id,v_user,v_id,c.name,c.key,coalesce(c.budget_amount,0),coalesce(c.goal_amount,0),coalesce(c.saved_amount,0),c.goal_deadline,coalesce(c.color,'#8B5CF6'),coalesce(c.sort_order,0),c.wallet_id,c.pocket_type
  from jsonb_to_recordset(p_categories) as c(id text,name text,key text,budget_amount integer,goal_amount integer,saved_amount integer,goal_deadline text,color text,sort_order integer,wallet_id text,pocket_type text);
end;
$$;
revoke all on function public.zheabraa_create_month(jsonb,jsonb) from public, anon;
grant execute on function public.zheabraa_create_month(jsonb,jsonb) to authenticated;

create or replace function public.zheabraa_reallocate_budget(p_month text,p_from text,p_to text,p_amount integer)
returns void language plpgsql security invoker set search_path = '' as $$
declare v_user uuid := auth.uid(); v_budget integer; v_used bigint;
begin
  if v_user is null or p_from is null or p_to is null or p_from = p_to or p_amount is null or p_amount <= 0 then raise exception 'Re-alokasi tidak valid'; end if;
  perform id from public.categories where user_id=v_user and month_id=p_month and id in (p_from,p_to) order by id for update;
  if (select count(*) from public.categories where user_id=v_user and month_id=p_month and id in (p_from,p_to)) <> 2 then raise exception 'Pocket tidak ditemukan'; end if;
  select budget_amount into v_budget from public.categories where user_id=v_user and month_id=p_month and id=p_from;
  select coalesce(sum(case when type='expense' then amount when type='refund' then -amount else 0 end),0) into v_used
    from public.transactions where user_id=v_user and month_id=p_month and category_id=p_from and goal_type is null;
  if p_amount > v_budget - greatest(0,v_used) then raise exception 'Budget sumber tidak mencukupi'; end if;
  update public.categories set budget_amount = budget_amount + case when id=p_from then -p_amount else p_amount end
    where user_id=v_user and month_id=p_month and id in (p_from,p_to);
end;
$$;
revoke all on function public.zheabraa_reallocate_budget(text,text,text,integer) from public, anon;
grant execute on function public.zheabraa_reallocate_budget(text,text,text,integer) to authenticated;

-- Merge backup rows without partial writes. The authenticated UID is never taken from the file.
create or replace function public.zheabraa_restore_backup(p_data jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  insert into public.wallets(id,user_id,name,color,opening_balance,sort_order,deleted)
  select id,v_user,name,color,opening_balance,sort_order,false from jsonb_to_recordset(p_data->'wallets') as r(id text,name text,color text,opening_balance integer,sort_order integer)
  on conflict(id,user_id) do update set name=excluded.name,color=excluded.color,opening_balance=excluded.opening_balance,sort_order=excluded.sort_order,deleted=false;

  insert into public.months(id,user_id,label,carry_over,carry_over_wallet_id,incomes,note,created_at)
  select id,v_user,label,carry_over,carry_over_wallet_id,incomes,note,created_at from jsonb_to_recordset(p_data->'months') as r(id text,label text,carry_over integer,carry_over_wallet_id text,incomes jsonb,note text,created_at bigint)
  on conflict(id,user_id) do update set label=excluded.label,carry_over=excluded.carry_over,carry_over_wallet_id=excluded.carry_over_wallet_id,incomes=excluded.incomes,note=excluded.note,created_at=excluded.created_at;

  insert into public.categories(id,user_id,month_id,name,key,budget_amount,goal_amount,saved_amount,goal_deadline,color,sort_order,wallet_id,pocket_type)
  select id,v_user,month_id,name,key,budget_amount,goal_amount,saved_amount,goal_deadline,color,sort_order,wallet_id,pocket_type from jsonb_to_recordset(p_data->'categories') as r(id text,month_id text,name text,key text,budget_amount integer,goal_amount integer,saved_amount integer,goal_deadline text,color text,sort_order integer,wallet_id text,pocket_type text)
  on conflict(id,user_id) do update set month_id=excluded.month_id,name=excluded.name,key=excluded.key,budget_amount=excluded.budget_amount,goal_amount=excluded.goal_amount,saved_amount=excluded.saved_amount,goal_deadline=excluded.goal_deadline,color=excluded.color,sort_order=excluded.sort_order,wallet_id=excluded.wallet_id,pocket_type=excluded.pocket_type;

  insert into public.transactions(id,user_id,month_id,date,amount,type,category_id,wallet_id,to_wallet_id,recurring_template_id,description,created_at,goal_type,from_saved_amount)
  select id,v_user,month_id,date,amount,type,category_id,wallet_id,to_wallet_id,recurring_template_id,description,created_at,goal_type,from_saved_amount from jsonb_to_recordset(p_data->'transactions') as r(id text,month_id text,date text,amount integer,type text,category_id text,wallet_id text,to_wallet_id text,recurring_template_id text,description text,created_at bigint,goal_type text,from_saved_amount integer)
  on conflict(id,user_id) do update set month_id=excluded.month_id,date=excluded.date,amount=excluded.amount,type=excluded.type,category_id=excluded.category_id,wallet_id=excluded.wallet_id,to_wallet_id=excluded.to_wallet_id,recurring_template_id=excluded.recurring_template_id,description=excluded.description,created_at=excluded.created_at,goal_type=excluded.goal_type,from_saved_amount=excluded.from_saved_amount;

  insert into public.recurring_templates(id,user_id,day_of_month,type,amount,category_id,wallet_id,to_wallet_id,description,active,skip_months,created_at)
  select id,v_user,day_of_month,type,amount,category_id,wallet_id,to_wallet_id,description,active,skip_months,created_at from jsonb_to_recordset(p_data->'templates') as r(id text,day_of_month integer,type text,amount integer,category_id text,wallet_id text,to_wallet_id text,description text,active boolean,skip_months jsonb,created_at bigint)
  on conflict(id,user_id) do update set day_of_month=excluded.day_of_month,type=excluded.type,amount=excluded.amount,category_id=excluded.category_id,wallet_id=excluded.wallet_id,to_wallet_id=excluded.to_wallet_id,description=excluded.description,active=excluded.active,skip_months=excluded.skip_months,created_at=excluded.created_at;

  insert into public.budget_templates(id,user_id,name,categories,created_at)
  select id,v_user,name,categories,created_at from jsonb_to_recordset(p_data->'budgetTemplates') as r(id text,name text,categories jsonb,created_at bigint)
  on conflict(id,user_id) do update set name=excluded.name,categories=excluded.categories,created_at=excluded.created_at;
end;
$$;
revoke all on function public.zheabraa_restore_backup(jsonb) from public, anon;
grant execute on function public.zheabraa_restore_backup(jsonb) to authenticated;

-- Abort the whole migration if any protected business data changed.
do $$
begin
  if exists (
    (select * from pg_temp.zheabraa_migration_fingerprints except select * from pg_temp.zheabraa_migration_before)
    union all
    (select * from pg_temp.zheabraa_migration_before except select * from pg_temp.zheabraa_migration_fingerprints)
  ) then
    raise exception 'Migration stopped: protected application data changed';
  end if;
end;
$$;
drop view pg_temp.zheabraa_migration_fingerprints;
commit;
