-- Zheabraa: READ-ONLY preflight for migration-audit-hardening.sql
-- Run in Supabase SQL Editor as database owner BEFORE applying the hardening migration.
-- Returns counts only; creates no objects and modifies no data.
-- Stop on any BLOCKER or investigate every REVIEW row first.

with checks as (
  select '01 Negative category budget_amount' as check_name, 'REVIEW' as severity, count(*) as affected
  from public.categories where budget_amount < 0
  union all
  select '02 Negative category goal_amount', 'REVIEW', count(*)
  from public.categories where goal_amount < 0
  union all
  select '03 Negative category saved_amount', 'REVIEW', count(*)
  from public.categories where saved_amount < 0
  union all
  select '04 Negative transaction amount', 'REVIEW', count(*)
  from public.transactions where amount < 0
  union all
  select '05 Invalid transaction type', 'REVIEW', count(*)
  from public.transactions where type not in ('expense', 'income', 'refund', 'transfer')
  union all
  select '06 Missing base migration columns', 'BLOCKER', count(*)
  from (values ('categories', 'virtual_saved_amount'), ('transactions', 'goal_type'), ('transactions', 'from_saved_amount'), ('transactions', 'from_virtual_saved_amount')) e(tbl, col)
  where not exists (
    select 1 from information_schema.columns c
    where c.table_schema = 'public' and c.table_name = e.tbl and c.column_name = e.col
  )
)
select check_name, case when affected = 0 then 'PASS' else severity end as status, affected
from checks
order by check_name;
