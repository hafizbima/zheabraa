-- Run before and after migration-financial-integrity.sql with app writes paused.
-- Save both result sets privately and compare count and fingerprint by table.
-- This checks that existing application rows were preserved. It does not
-- back up data or verify authenticated access, schema, or function behavior.
-- New migration columns are deliberately excluded from the fingerprint.
with application_tables(table_name) as (
  values ('wallets'), ('months'), ('categories'), ('transactions'),
         ('recurring_templates'), ('budget_templates')
), row_fingerprints as (
  select 'wallets' as table_name, user_id, id, md5(to_jsonb(w)::text) as row_hash
  from public.wallets w
  union all
  select 'months', user_id, id, md5(to_jsonb(m)::text)
  from public.months m
  union all
  select 'categories', user_id, id,
    md5((to_jsonb(c) - array['wallet_id', 'pocket_type'])::text)
  from public.categories c
  union all
  select 'transactions', user_id, id,
    md5((to_jsonb(t) - array['goal_type', 'from_saved_amount'])::text)
  from public.transactions t
  union all
  select 'recurring_templates', user_id, id, md5(to_jsonb(r)::text)
  from public.recurring_templates r
  union all
  select 'budget_templates', user_id, id, md5(to_jsonb(b)::text)
  from public.budget_templates b
)
select a.table_name, count(r.row_hash) as row_count,
  md5(coalesce(string_agg(r.row_hash, '' order by r.user_id, r.id), '')) as fingerprint
from application_tables a
left join row_fingerprints r on a.table_name = r.table_name
group by a.table_name
order by a.table_name;
