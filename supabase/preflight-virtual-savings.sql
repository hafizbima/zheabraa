-- SELECT ONLY. Run in the Supabase SQL Editor before applying the migration.
-- Do not share personal transaction details. Review positive saved balances
-- before deciding how much of each is virtual; never infer from total alone.
with checks as (
  select '01 Missing required RPCs' as check_name, 'BLOCKER' as severity, count(*) as affected
  from (values ('public.zheabraa_save_goal(text,text,text,text,integer,text,text,text,bigint)'),
    ('public.zheabraa_create_month(jsonb,jsonb)'), ('public.zheabraa_restore_backup(jsonb)')) f(signature)
  where to_regprocedure(f.signature) is null
  union all
  select '02 Missing RLS on affected tables', 'BLOCKER', count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relname in ('categories','transactions') and not c.relrowsecurity
  union all
  select '03 Negative saved balances', 'BLOCKER', count(*) from public.categories where saved_amount < 0
  union all
  select '04 Legacy positive savings needing classification', 'REVIEW', count(*) from public.categories where saved_amount > 0
  union all
  select '05 Legacy withdrawals without recorded physical split', 'REVIEW', count(*) from public.transactions where goal_type='withdraw' and from_saved_amount is null
)
select check_name, case when affected=0 then 'PASS' else severity end as status, affected from checks order by check_name;
