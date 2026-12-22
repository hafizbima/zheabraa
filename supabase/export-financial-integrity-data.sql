-- Browser-only, read-only snapshot for the financial migration.
-- Run as database owner in the Supabase SQL Editor and download the results as CSV.
-- Export contains private financial data; do not share or commit it.
-- Data is aggregated per table to avoid the editor's row display limit.
-- This is not a pg_dump archive or full-project backup.
with snapshot as (
  select 'wallets' as section, count(*) as row_count,
    coalesce(jsonb_agg(to_jsonb(w) order by w.user_id, w.id), '[]'::jsonb) as records
  from public.wallets w
  union all
  select 'months', count(*),
    coalesce(jsonb_agg(to_jsonb(m) order by m.user_id, m.id), '[]'::jsonb)
  from public.months m
  union all
  select 'categories', count(*),
    coalesce(jsonb_agg(to_jsonb(c) order by c.user_id, c.id), '[]'::jsonb)
  from public.categories c
  union all
  select 'transactions', count(*),
    coalesce(jsonb_agg(to_jsonb(t) order by t.user_id, t.id), '[]'::jsonb)
  from public.transactions t
  union all
  select 'recurring_templates', count(*),
    coalesce(jsonb_agg(to_jsonb(r) order by r.user_id, r.id), '[]'::jsonb)
  from public.recurring_templates r
  union all
  select 'budget_templates', count(*),
    coalesce(jsonb_agg(to_jsonb(b) order by b.user_id, b.id), '[]'::jsonb)
  from public.budget_templates b
  union all
  select '_policies', count(*),
    coalesce(jsonb_agg(to_jsonb(p) order by p.tablename, p.policyname), '[]'::jsonb)
  from pg_policies p
  where p.schemaname = 'public'
    and p.tablename in ('wallets', 'months', 'categories', 'transactions', 'recurring_templates', 'budget_templates')
  union all
  select '_columns', count(*),
    coalesce(jsonb_agg(to_jsonb(c) order by c.table_name, c.ordinal_position), '[]'::jsonb)
  from information_schema.columns c
  where c.table_schema = 'public'
    and c.table_name in ('wallets', 'months', 'categories', 'transactions', 'recurring_templates', 'budget_templates')
  union all
  select '_migration_functions', count(*),
    coalesce(jsonb_agg(jsonb_build_object(
      'signature', p.oid::regprocedure::text,
      'definition', pg_get_functiondef(p.oid),
      'owner', pg_get_userbyid(p.proowner),
      'acl', p.proacl::text
    ) order by p.oid), '[]'::jsonb)
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prokind = 'f'
    and p.proname in ('zheabraa_save_goal', 'zheabraa_create_month',
      'zheabraa_reallocate_budget', 'zheabraa_restore_backup')
)
select section, row_count, md5(records::text) as export_checksum,
  records::text as records_json
from snapshot
order by section;
