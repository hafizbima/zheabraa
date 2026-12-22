-- Run only after read-only preflight and a fresh verified backup.
-- Additive: existing balance fields and transaction fields are not modified.
-- A NULL virtual_saved_amount on a positive saved_amount means the historical split is unknown.
begin;
set local lock_timeout = '5s';
lock table public.categories, public.transactions in share row exclusive mode;
alter table public.categories add column if not exists virtual_saved_amount integer;
alter table public.transactions add column if not exists from_virtual_saved_amount integer;
alter table public.categories alter column virtual_saved_amount set default 0;
do $constraints$
begin
  if not exists (select 1 from pg_constraint where conrelid='public.categories'::regclass and conname='categories_virtual_saved_valid') then
    alter table public.categories add constraint categories_virtual_saved_valid check (virtual_saved_amount is null or (virtual_saved_amount >= 0 and virtual_saved_amount <= saved_amount));
  end if;
  if not exists (select 1 from pg_constraint where conrelid='public.transactions'::regclass and conname='transactions_virtual_split_valid') then
    alter table public.transactions add constraint transactions_virtual_split_valid check (
      from_virtual_saved_amount is null or (
        goal_type is not distinct from 'withdraw' and from_saved_amount is not null and
        from_saved_amount >= 0 and from_virtual_saved_amount >= 0 and
        from_saved_amount::bigint + from_virtual_saved_amount::bigint <= amount
      )
    );
  end if;
end;
$constraints$;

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
  v_from_virtual integer := 0;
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

  if v_cat.saved_amount > 0 and v_cat.virtual_saved_amount is null then
    raise exception 'Saldo tabungan lama perlu diklasifikasikan';
  end if;
  if p_kind = 'withdraw' then
    select coalesce(sum(case when type = 'expense' then amount when type = 'refund' then -amount else 0 end), 0)
    into v_used from public.transactions
    where user_id = v_user and month_id = p_month and category_id = p_category and goal_type is null;
    v_from_saved := least(greatest(v_cat.saved_amount - coalesce(v_cat.virtual_saved_amount, 0), 0), p_amount);
    v_from_virtual := least(coalesce(v_cat.virtual_saved_amount, 0), p_amount - v_from_saved);
    v_from_budget := p_amount - v_from_saved - v_from_virtual;
    if v_from_budget > greatest(0, v_cat.budget_amount - greatest(0, v_used)) then
      raise exception 'Saldo tabungan tidak mencukupi';
    end if;
  end if;
  insert into public.transactions (id, user_id, month_id, date, amount, type, category_id, wallet_id, description, created_at, goal_type, from_saved_amount, from_virtual_saved_amount)
    values (p_id, v_user, p_month, p_date, p_amount, 'expense', p_category, p_wallet, coalesce(p_description, ''), p_created_at, p_kind, case when p_kind = 'withdraw' then v_from_saved else null end, case when p_kind = 'withdraw' then v_from_virtual else null end);
  update public.categories set
    saved_amount = saved_amount + case when p_kind = 'deposit' then p_amount else -(v_from_saved + v_from_virtual) end,
    virtual_saved_amount = coalesce(virtual_saved_amount, 0) - v_from_virtual,
    budget_amount = budget_amount - v_from_budget,
    wallet_id = coalesce(wallet_id, p_wallet), pocket_type = 'saving'
    where id = p_category and user_id = v_user and month_id = p_month;
end;
$$;
create or replace function public.zheabraa_create_month(p_month jsonb, p_categories jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare v_user uuid := auth.uid(); v_id text := p_month->>'id';
begin
  if v_user is null or v_id is null or v_id !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then raise exception 'Bulan tidak valid'; end if;
  if exists (select 1 from jsonb_array_elements(p_categories) c where coalesce((c->>'saved_amount')::integer,0) > 0 and c->>'virtual_saved_amount' is null) then raise exception 'Klasifikasi saldo tabungan diperlukan. Perbarui aplikasi.'; end if;
  insert into public.months(id,user_id,label,carry_over,incomes,note,created_at,carry_over_wallet_id)
  values (v_id,v_user,p_month->>'label',coalesce((p_month->>'carry_over')::integer,0),coalesce(p_month->'incomes','[]'),coalesce(p_month->>'note',''),coalesce((p_month->>'created_at')::bigint,0),p_month->>'carry_over_wallet_id')
  on conflict (id,user_id) do nothing;
  if not found then return; end if;
  insert into public.categories(id,user_id,month_id,name,key,budget_amount,goal_amount,saved_amount,virtual_saved_amount,goal_deadline,color,sort_order,wallet_id,pocket_type)
  select c.id,v_user,v_id,c.name,c.key,coalesce(c.budget_amount,0),coalesce(c.goal_amount,0),coalesce(c.saved_amount,0),coalesce(c.virtual_saved_amount,0),c.goal_deadline,coalesce(c.color,'#8B5CF6'),coalesce(c.sort_order,0),c.wallet_id,c.pocket_type
  from jsonb_to_recordset(p_categories) as c(id text,name text,key text,budget_amount integer,goal_amount integer,saved_amount integer,virtual_saved_amount integer,goal_deadline text,color text,sort_order integer,wallet_id text,pocket_type text);
end;
$$;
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

  insert into public.categories(id,user_id,month_id,name,key,budget_amount,goal_amount,saved_amount,virtual_saved_amount,goal_deadline,color,sort_order,wallet_id,pocket_type)
  select id,v_user,month_id,name,key,budget_amount,goal_amount,saved_amount,virtual_saved_amount,goal_deadline,color,sort_order,wallet_id,pocket_type from jsonb_to_recordset(p_data->'categories') as r(id text,month_id text,name text,key text,budget_amount integer,goal_amount integer,saved_amount integer,virtual_saved_amount integer,goal_deadline text,color text,sort_order integer,wallet_id text,pocket_type text)
  on conflict(id,user_id) do update set month_id=excluded.month_id,name=excluded.name,key=excluded.key,budget_amount=excluded.budget_amount,goal_amount=excluded.goal_amount,saved_amount=excluded.saved_amount,virtual_saved_amount=excluded.virtual_saved_amount,goal_deadline=excluded.goal_deadline,color=excluded.color,sort_order=excluded.sort_order,wallet_id=excluded.wallet_id,pocket_type=excluded.pocket_type;

  insert into public.transactions(id,user_id,month_id,date,amount,type,category_id,wallet_id,to_wallet_id,recurring_template_id,description,created_at,goal_type,from_saved_amount,from_virtual_saved_amount)
  select id,v_user,month_id,date,amount,type,category_id,wallet_id,to_wallet_id,recurring_template_id,description,created_at,goal_type,from_saved_amount,from_virtual_saved_amount from jsonb_to_recordset(p_data->'transactions') as r(id text,month_id text,date text,amount integer,type text,category_id text,wallet_id text,to_wallet_id text,recurring_template_id text,description text,created_at bigint,goal_type text,from_saved_amount integer,from_virtual_saved_amount integer)
  on conflict(id,user_id) do update set month_id=excluded.month_id,date=excluded.date,amount=excluded.amount,type=excluded.type,category_id=excluded.category_id,wallet_id=excluded.wallet_id,to_wallet_id=excluded.to_wallet_id,recurring_template_id=excluded.recurring_template_id,description=excluded.description,created_at=excluded.created_at,goal_type=excluded.goal_type,from_saved_amount=excluded.from_saved_amount,from_virtual_saved_amount=excluded.from_virtual_saved_amount;

  insert into public.recurring_templates(id,user_id,day_of_month,type,amount,category_id,wallet_id,to_wallet_id,description,active,skip_months,created_at)
  select id,v_user,day_of_month,type,amount,category_id,wallet_id,to_wallet_id,description,active,skip_months,created_at from jsonb_to_recordset(p_data->'templates') as r(id text,day_of_month integer,type text,amount integer,category_id text,wallet_id text,to_wallet_id text,description text,active boolean,skip_months jsonb,created_at bigint)
  on conflict(id,user_id) do update set day_of_month=excluded.day_of_month,type=excluded.type,amount=excluded.amount,category_id=excluded.category_id,wallet_id=excluded.wallet_id,to_wallet_id=excluded.to_wallet_id,description=excluded.description,active=excluded.active,skip_months=excluded.skip_months,created_at=excluded.created_at;

  insert into public.budget_templates(id,user_id,name,categories,created_at)
  select id,v_user,name,categories,created_at from jsonb_to_recordset(p_data->'budgetTemplates') as r(id text,name text,categories jsonb,created_at bigint)
  on conflict(id,user_id) do update set name=excluded.name,categories=excluded.categories,created_at=excluded.created_at;
end;
$$;
revoke all on function public.zheabraa_save_goal(text,text,text,text,integer,text,text,text,bigint) from public, anon;
grant execute on function public.zheabraa_save_goal(text,text,text,text,integer,text,text,text,bigint) to authenticated;
revoke all on function public.zheabraa_create_month(jsonb,jsonb) from public, anon;
grant execute on function public.zheabraa_create_month(jsonb,jsonb) to authenticated;
revoke all on function public.zheabraa_restore_backup(jsonb) from public, anon;
grant execute on function public.zheabraa_restore_backup(jsonb) to authenticated;

-- Replace only an existing widget reader, preserve token scope and grants.
do $optional$
begin
  if to_regprocedure('public.zheabraa_widget_read(text,text)') is not null then
    execute $widget$
create or replace function public.zheabraa_widget_read(p_token text, p_month text)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_user uuid;
  v_month jsonb;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'Widget token invalid or expired' using errcode = '28000';
  end if;
  select t.user_id into v_user
  from zheabraa_widget_private.tokens t
  where t.token_hash = pg_catalog.sha256(pg_catalog.convert_to(p_token, 'UTF8'))
    and t.expires_at > pg_catalog.now();
  if v_user is null then
    raise exception 'Widget token invalid or expired' using errcode = '28000';
  end if;
  if p_month is null or p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then
    raise exception 'Month invalid' using errcode = '22023';
  end if;

  select pg_catalog.jsonb_build_object(
    'id', m.id, 'carryOver', m.carry_over,
    'categories', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', c.id, 'name', c.name, 'budgetAmount', c.budget_amount,
        'goalAmount', c.goal_amount, 'savedAmount', c.saved_amount, 'pocketType', c.pocket_type,
        'color', c.color
      ) order by c.sort_order, c.id)
      from public.categories c where c.user_id = v_user and c.month_id = m.id
    ), '[]'::jsonb),
    'transactions', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', x.id, 'type', x.type, 'amount', x.amount,
        'categoryId', x.category_id, 'recurringTemplateId', x.recurring_template_id,
        'fromSavedAmount', x.from_saved_amount,
        'fromVirtualSavedAmount', x.from_virtual_saved_amount,
        'goalType', coalesce(x.goal_type, case
          when pg_catalog.strpos(x.description, '[goal-deposit]') > 0
            or x.description like 'Menabung ke %' or x.description like 'Setor ke %' then 'deposit'
          when pg_catalog.strpos(x.description, '[goal-withdraw]') > 0
            or x.description like 'Pakai tabungan %' or x.description like 'Tarik tabungan %' then 'withdraw'
          else null end)
      ))
      from public.transactions x where x.user_id = v_user and x.month_id = m.id
    ), '[]'::jsonb)
  ) into v_month
  from public.months m where m.user_id = v_user and m.id = p_month;

  return pg_catalog.jsonb_build_object(
    'month', v_month,
    'templates', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', r.id, 'type', r.type, 'amount', r.amount,
        'categoryId', r.category_id, 'active', r.active, 'skipMonths', r.skip_months,
        'dayOfMonth', r.day_of_month
      ))
      from public.recurring_templates r
      where r.user_id = v_user and r.type = 'bill' and r.active = true and r.category_id is null
    ), '[]'::jsonb)
  );
end;
$$;
$widget$;
    revoke all on function public.zheabraa_widget_read(text,text) from public, anon, authenticated;
    grant execute on function public.zheabraa_widget_read(text,text) to anon, authenticated;
  end if;
end;
$optional$;
commit;
