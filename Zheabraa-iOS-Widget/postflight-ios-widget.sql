-- Run after migration-ios-widget.sql, without exposing widget tokens or data.
with expected_rpc(signature, anon_allowed) as (
  values ('public.zheabraa_widget_issue()', false),
         ('public.zheabraa_widget_read(text,text)', true),
         ('public.zheabraa_widget_revoke(text)', true)
), rpc_checks as (
  select e.signature as check_name,
    case when p.oid is not null and p.prosecdef
      and has_function_privilege('authenticated', p.oid, 'EXECUTE')
      and has_function_privilege('anon', p.oid, 'EXECUTE') = e.anon_allowed
      and not exists (
        select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
        where a.grantee = 0 and a.privilege_type = 'EXECUTE'
      )
      then 'PASS' else 'BLOCKER' end as status
  from expected_rpc e left join pg_proc p on p.oid = to_regprocedure(e.signature)
)
select check_name, status from rpc_checks
union all
select 'Widget token table private and RLS enabled',
  case when exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'zheabraa_widget_private' and c.relname = 'tokens'
      and c.relrowsecurity
      and not has_schema_privilege('anon', n.oid, 'USAGE')
      and not has_schema_privilege('authenticated', n.oid, 'USAGE')
      and not has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE')
      and not has_table_privilege('authenticated', c.oid, 'SELECT,INSERT,UPDATE,DELETE')
  ) then 'PASS' else 'BLOCKER' end;
