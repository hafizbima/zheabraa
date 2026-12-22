-- Run after the financial migration, before deploying the new frontend.
-- SELECT-only; verifies metadata and aggregate counts, not actual RPC behavior.
-- BLOCKER or SQL error: stop. Legacy withdrawals without split remain REVIEW.
with expected_columns(table_name, column_name, data_type) as (
  values ('categories', 'wallet_id', 'text'),
         ('categories', 'pocket_type', 'text'),
         ('transactions', 'goal_type', 'text'),
         ('transactions', 'from_saved_amount', 'integer')
), expected_functions(signature) as (
  values ('public.zheabraa_save_goal(text,text,text,text,integer,text,text,text,bigint)'),
         ('public.zheabraa_create_month(jsonb,jsonb)'),
         ('public.zheabraa_reallocate_budget(text,text,text,integer)'),
         ('public.zheabraa_restore_backup(jsonb)')
), target_functions as (
  select p.*
  from expected_functions e
  join pg_proc p on p.oid = to_regprocedure(e.signature)
), checks as (
  select '01 Missing or incorrect migration columns' as check_name, 'BLOCKER' as severity, count(*) as affected
  from expected_columns e
  where not exists (
    select 1 from information_schema.columns c where c.table_schema = 'public'
      and c.table_name = e.table_name and c.column_name = e.column_name and c.data_type = e.data_type
  )
  union all
  select '02 Missing financial RPCs', 'BLOCKER', count(*)
  from expected_functions e where to_regprocedure(e.signature) is null
  union all
  select '03 RPCs bypassing caller privileges', 'BLOCKER', count(*)
  from target_functions p where p.prosecdef
  union all
  select '04 RPCs executable by PUBLIC or anon', 'BLOCKER', count(*)
  from target_functions p where has_function_privilege('anon', p.oid, 'EXECUTE')
    or exists (
      select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
      where a.grantee = 0 and a.privilege_type = 'EXECUTE'
    )
  union all
  select '05 RPCs not executable by authenticated', 'BLOCKER', count(*)
  from target_functions p where not has_function_privilege('authenticated', p.oid, 'EXECUTE')
  union all
  select '06 Application tables without RLS', 'BLOCKER', count(*)
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname in (
    'wallets','months','categories','transactions','recurring_templates','budget_templates'
  ) and not c.relrowsecurity
  union all
  select '07 Legacy goals not classified', 'BLOCKER', count(*)
  from public.transactions t where t.goal_type is null and (
    t.description like '%[goal-deposit]%' or t.description like 'Menabung ke %'
    or t.description like 'Setor ke %' or t.description like '%[goal-withdraw]%'
    or t.description like 'Pakai tabungan %' or t.description like 'Tarik tabungan %'
  )
  union all
  select '08 Invalid goal type or recorded withdrawal split', 'BLOCKER', count(*)
  from public.transactions t where
    t.goal_type not in ('deposit','withdraw') or (t.from_saved_amount is not null and (
      t.goal_type is distinct from 'withdraw' or t.from_saved_amount < 0 or t.from_saved_amount > t.amount
    ))
  union all
  select '09 Legacy withdrawals without recorded split', 'REVIEW', count(*)
  from public.transactions t where t.goal_type = 'withdraw' and t.from_saved_amount is null
)
select check_name, case when affected = 0 then 'PASS' else severity end as status, affected
from checks
order by check_name;
