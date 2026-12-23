-- Zheabraa: Restore to_wallet_id ownership check on recurring_templates RLS policies
-- while keeping (select auth.uid()) initplan optimization.
-- Uses ALTER POLICY so there is zero window where the table lacks an RLS policy.

set local lock_timeout = '5s';

alter policy templates_insert on public.recurring_templates
  with check (
    ((select auth.uid()) = user_id)
    and (category_id is null or exists (
      select 1 from public.categories c
      where c.id = recurring_templates.category_id and c.user_id = (select auth.uid())
    ))
    and (wallet_id is null or exists (
      select 1 from public.wallets w
      where w.id = recurring_templates.wallet_id and w.user_id = (select auth.uid()) and w.deleted = false
    ))
    and (to_wallet_id is null or exists (
      select 1 from public.wallets w
      where w.id = recurring_templates.to_wallet_id and w.user_id = (select auth.uid()) and w.deleted = false
    ))
  );

alter policy templates_update on public.recurring_templates
  using ((select auth.uid()) = user_id)
  with check (
    ((select auth.uid()) = user_id)
    and (category_id is null or exists (
      select 1 from public.categories c
      where c.id = recurring_templates.category_id and c.user_id = (select auth.uid())
    ))
    and (wallet_id is null or exists (
      select 1 from public.wallets w
      where w.id = recurring_templates.wallet_id and w.user_id = (select auth.uid()) and w.deleted = false
    ))
    and (to_wallet_id is null or exists (
      select 1 from public.wallets w
      where w.id = recurring_templates.to_wallet_id and w.user_id = (select auth.uid()) and w.deleted = false
    ))
  );
