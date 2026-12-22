-- Zheabraa: read-only readiness check for an existing database.
-- Run in the Supabase SQL Editor as the database owner, before the migration.
-- This query returns counts and schema status only. It creates no fixtures,
-- functions, tables or rows and changes no data, policies or balances.
-- BLOCKER or SQL error: stop. REVIEW: investigate before migration.
-- PASS is not a substitute for authenticated integration tests.

with expected_schema(table_name, policy_prefix, columns) as (
  values
    ('wallets', 'wallets', 'id,user_id,name,color,opening_balance,sort_order,deleted,created_at'),
    ('months', 'months', 'id,user_id,label,carry_over,incomes,note,created_at,carry_over_wallet_id'),
    ('categories', 'categories', 'id,user_id,month_id,name,key,budget_amount,goal_amount,saved_amount,goal_deadline,color,sort_order'),
    ('transactions', 'transactions', 'id,user_id,month_id,date,amount,type,category_id,wallet_id,to_wallet_id,recurring_template_id,description,created_at'),
    ('recurring_templates', 'templates', 'id,user_id,day_of_month,type,amount,category_id,wallet_id,to_wallet_id,description,active,skip_months,created_at'),
    ('budget_templates', 'budget_templates', 'id,user_id,name,categories,created_at')
), expected_columns as (
  select e.table_name, c.column_name
  from expected_schema e
  cross join lateral unnest(string_to_array(e.columns, ',')) as c(column_name)
), expected_policies as (
  select e.table_name, e.policy_prefix || '_' || lower(p.cmd) as policy_name, p.cmd
  from expected_schema e
  cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) as p(cmd)
), checks as (
  select '01 Missing prerequisite columns' as check_name, 'BLOCKER' as severity, count(*) as affected
  from expected_columns e
  where not exists (
    select 1 from information_schema.columns c
    where c.table_schema = 'public' and c.table_name = e.table_name and c.column_name = e.column_name
  )
  union all
  select '02 Tables without RLS', 'BLOCKER', count(*)
  from expected_schema e
  where not exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = e.table_name and c.relrowsecurity
  )
  union all
  select '03 Expected policies missing', 'BLOCKER', count(*)
  from expected_policies e
  where not exists (
    select 1 from pg_policies p
    where p.schemaname = 'public' and p.tablename = e.table_name
      and p.policyname = e.policy_name and p.cmd = e.cmd
  )
  union all
  select '04 Diagnostic role restricted by RLS', 'BLOCKER', count(*)
  from expected_schema e
  where row_security_active(to_regclass('public.' || e.table_name))
  union all
  select '05 Unexpected policies to review', 'REVIEW', count(*)
  from pg_policies p
  join expected_schema s on s.table_name = p.tablename
  where p.schemaname = 'public' and not exists (
    select 1 from expected_policies e where e.table_name = p.tablename
      and e.policy_name = p.policyname and e.cmd = p.cmd
  )
  union all
  select '06 Transactions without owned month', 'REVIEW', count(*)
  from public.transactions t
  where not exists (
    select 1 from public.months m where m.id = t.month_id and m.user_id = t.user_id
  )
  union all
  select '07 Transactions with missing or cross-month category', 'REVIEW', count(*)
  from public.transactions t
  where t.category_id is not null and not exists (
    select 1 from public.categories c where c.id = t.category_id
      and c.user_id = t.user_id and c.month_id = t.month_id
  )
  union all
  select '08 Transactions with missing or non-owned wallet', 'REVIEW', count(*)
  from public.transactions t
  where (t.wallet_id is not null and not exists (
    select 1 from public.wallets w where w.id = t.wallet_id and w.user_id = t.user_id
  )) or (t.to_wallet_id is not null and not exists (
    select 1 from public.wallets w where w.id = t.to_wallet_id and w.user_id = t.user_id
  ))
  union all
  select '09 Transfers with invalid endpoints', 'REVIEW', count(*)
  from public.transactions t where t.type = 'transfer'
    and (t.wallet_id is null or t.to_wallet_id is null or t.wallet_id = t.to_wallet_id)
  union all
  select '10 Categories without owned month', 'REVIEW', count(*)
  from public.categories c
  where not exists (
    select 1 from public.months m where m.id = c.month_id and m.user_id = c.user_id
  )
  union all
  select '11 Legacy withdrawals without recorded split', 'REVIEW', count(*)
  from public.transactions t
  where coalesce(
    to_jsonb(t)->>'goal_type',
    case when t.description like '%[goal-withdraw]%' or t.description like 'Pakai tabungan %'
      or t.description like 'Tarik tabungan %' then 'withdraw' end
  ) = 'withdraw' and to_jsonb(t)->>'from_saved_amount' is null
)
select check_name, case when affected = 0 then 'PASS' else severity end as status, affected
from checks
order by check_name;
