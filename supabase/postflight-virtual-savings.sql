-- SELECT ONLY. Run after migration, before deploying the new application.
with checks as (
  select '01 Missing migration columns' as check_name, 'BLOCKER' as severity, count(*) as affected
  from (values ('categories','virtual_saved_amount'),('transactions','from_virtual_saved_amount')) e(table_name,column_name)
  where not exists (select 1 from information_schema.columns c where c.table_schema='public' and c.table_name=e.table_name and c.column_name=e.column_name and c.data_type='integer')
  union all
  select '02 Invalid category split', 'BLOCKER', count(*) from public.categories where virtual_saved_amount < 0 or virtual_saved_amount > saved_amount
  union all
  select '03 Invalid withdrawal split', 'BLOCKER', count(*) from public.transactions where from_virtual_saved_amount is not null and (goal_type is distinct from 'withdraw' or from_saved_amount is null or from_saved_amount < 0 or from_virtual_saved_amount < 0 or from_saved_amount::bigint + from_virtual_saved_amount::bigint > amount)
  union all
  select '04 Missing or unvalidated constraints', 'BLOCKER', count(*) from (values ('public.categories'::regclass,'categories_virtual_saved_valid'),('public.transactions'::regclass,'transactions_virtual_split_valid')) expected(rel, name)
  where not exists (select 1 from pg_constraint c where c.conrelid=expected.rel and c.conname=expected.name and c.convalidated)
  union all
  select '05 Legacy positive savings still unclassified', 'REVIEW', count(*) from public.categories where saved_amount>0 and virtual_saved_amount is null
  union all
  select '06 Legacy withdrawals without physical split', 'REVIEW', count(*) from public.transactions where goal_type='withdraw' and from_saved_amount is null
  union all
  select '07 Missing, privileged, or publicly executable financial RPCs', 'BLOCKER', count(*)
  from (values ('public.zheabraa_save_goal(text,text,text,text,integer,text,text,text,bigint)'),('public.zheabraa_create_month(jsonb,jsonb)'),('public.zheabraa_restore_backup(jsonb)')) e(signature)
  left join pg_proc p on p.oid=to_regprocedure(e.signature)
  where p.oid is null or p.prosecdef or has_function_privilege('anon',p.oid,'EXECUTE') or not has_function_privilege('authenticated',p.oid,'EXECUTE')
    or exists (select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee=0 and a.privilege_type='EXECUTE')
  union all
  select '08 RLS disabled on affected tables', 'BLOCKER', count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ('categories','transactions') and not c.relrowsecurity
)
select check_name, case when affected=0 then 'PASS' else severity end as status, affected from checks order by check_name;
