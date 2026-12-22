-- Zheabraa: READ-ONLY postflight for migration-audit-hardening.sql
with checks as (
  select '01 Missing hardening indexes' as check_name, 'BLOCKER' as severity, count(*) as affected
  from (values ('idx_transactions_wallet'), ('idx_transactions_to_wallet'), ('idx_transactions_month_category'), ('idx_transactions_month_goal')) e(idx_name)
  where not exists (
    select 1 from pg_indexes i
    where i.schemaname = 'public' and i.tablename = 'transactions' and i.indexname = e.idx_name
  )
  union all
  select '02 Missing CHECK constraints', 'BLOCKER', count(*)
  from (values ('public.categories'::regclass, 'categories_amounts_non_negative'), ('public.transactions'::regclass, 'transactions_amount_non_negative'), ('public.transactions'::regclass, 'transactions_type_valid')) e(rel, cname)
  where not exists (
    select 1 from pg_constraint c where c.conrelid = e.rel and c.conname = e.cname
  )
  union all
  select '03 Missing goal immutability trigger', 'BLOCKER', count(*)
  from (values ('trg_guard_goal_transaction')) e(tname)
  where not exists (
    select 1 from pg_trigger t where t.tgrelid = 'public.transactions'::regclass and t.tgname = e.tname and not t.tgisinternal
  )
  union all
  select '04 Missing or misconfigured RPCs', 'BLOCKER', count(*)
  from (values ('public.zheabraa_reset_all()'), ('public.zheabraa_restore_backup(jsonb)')) e(sig)
  left join pg_proc p on p.oid = to_regprocedure(e.sig)
  where p.oid is null or p.prosecdef
    or has_function_privilege('anon', p.oid, 'EXECUTE')
    or not has_function_privilege('authenticated', p.oid, 'EXECUTE')
    or exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0 and a.privilege_type = 'EXECUTE')
)
select check_name, case when affected = 0 then 'PASS' else severity end as status, affected
from checks
order by check_name;
