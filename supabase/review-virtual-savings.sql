-- PRIVATE SELECT ONLY. Inspect in the SQL Editor after migration.
-- The values are not proof of the physical/virtual split. Compare with actual
-- transaction records and your own reconciliation; do not send these rows publicly.
select c.user_id, c.month_id, c.id as category_id, c.name, c.saved_amount,
  c.budget_amount, c.virtual_saved_amount,
  coalesce(sum(t.amount) filter (where t.goal_type='deposit'),0) as recorded_deposits_this_month,
  coalesce(sum(t.from_saved_amount) filter (where t.goal_type='withdraw'),0) as recorded_cash_withdrawals_this_month,
  count(t.id) filter (where t.goal_type='withdraw' and t.from_saved_amount is null) as unknown_withdrawals
from public.categories c left join public.transactions t on t.user_id=c.user_id and t.month_id=c.month_id and t.category_id=c.id
where c.saved_amount>0 and c.virtual_saved_amount is null
group by c.user_id,c.month_id,c.id,c.name,c.saved_amount,c.budget_amount,c.virtual_saved_amount
order by c.user_id,c.month_id,c.id;
