-- Zheabraa: Optimize all 24 RLS policies to evaluate auth.uid() once per statement
-- via (select auth.uid()) instead of per row (Supabase advisor: 0003_auth_rls_initplan).
-- Uses ALTER POLICY so there is zero window where a table lacks an RLS policy.

set local lock_timeout = '5s';

-- wallets
alter policy wallets_select on public.wallets
  using ((select auth.uid()) = user_id);
alter policy wallets_insert on public.wallets
  with check ((select auth.uid()) = user_id);
alter policy wallets_update on public.wallets
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
alter policy wallets_delete on public.wallets
  using ((select auth.uid()) = user_id);

-- months
alter policy months_select on public.months
  using ((select auth.uid()) = user_id);
alter policy months_insert on public.months
  with check ((select auth.uid()) = user_id);
alter policy months_update on public.months
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
alter policy months_delete on public.months
  using ((select auth.uid()) = user_id);

-- budget_templates
alter policy budget_templates_select on public.budget_templates
  using ((select auth.uid()) = user_id);
alter policy budget_templates_insert on public.budget_templates
  with check ((select auth.uid()) = user_id);
alter policy budget_templates_update on public.budget_templates
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
alter policy budget_templates_delete on public.budget_templates
  using ((select auth.uid()) = user_id);

-- categories
alter policy categories_select on public.categories
  using ((select auth.uid()) = user_id);
alter policy categories_insert on public.categories
  with check (
    ((select auth.uid()) = user_id)
    and (exists (
      select 1 from public.months m
      where m.id = categories.month_id and m.user_id = (select auth.uid())
    ))
    and (wallet_id is null or exists (
      select 1 from public.wallets w
      where w.id = categories.wallet_id and w.user_id = (select auth.uid())
    ))
  );
alter policy categories_update on public.categories
  using ((select auth.uid()) = user_id)
  with check (
    ((select auth.uid()) = user_id)
    and (exists (
      select 1 from public.months m
      where m.id = categories.month_id and m.user_id = (select auth.uid())
    ))
    and (wallet_id is null or exists (
      select 1 from public.wallets w
      where w.id = categories.wallet_id and w.user_id = (select auth.uid())
    ))
  );
alter policy categories_delete on public.categories
  using ((select auth.uid()) = user_id);

-- recurring_templates
alter policy templates_select on public.recurring_templates
  using ((select auth.uid()) = user_id);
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
alter policy templates_delete on public.recurring_templates
  using ((select auth.uid()) = user_id);

-- transactions
alter policy transactions_select on public.transactions
  using ((select auth.uid()) = user_id);
alter policy transactions_insert on public.transactions
  with check (
    ((select auth.uid()) = user_id)
    and (exists (
      select 1 from public.months m
      where m.id = transactions.month_id and m.user_id = (select auth.uid())
    ))
    and (category_id is null or exists (
      select 1 from public.categories c
      where c.id = transactions.category_id and c.month_id = transactions.month_id and c.user_id = (select auth.uid())
    ))
    and (wallet_id is null or exists (
      select 1 from public.wallets w
      where w.id = transactions.wallet_id and w.user_id = (select auth.uid())
    ))
    and (to_wallet_id is null or exists (
      select 1 from public.wallets w
      where w.id = transactions.to_wallet_id and w.user_id = (select auth.uid())
    ))
    and (type <> 'transfer'::text or (wallet_id is not null and to_wallet_id is not null and wallet_id <> to_wallet_id))
  );
alter policy transactions_update on public.transactions
  using ((select auth.uid()) = user_id)
  with check (
    ((select auth.uid()) = user_id)
    and (exists (
      select 1 from public.months m
      where m.id = transactions.month_id and m.user_id = (select auth.uid())
    ))
    and (category_id is null or exists (
      select 1 from public.categories c
      where c.id = transactions.category_id and c.month_id = transactions.month_id and c.user_id = (select auth.uid())
    ))
    and (wallet_id is null or exists (
      select 1 from public.wallets w
      where w.id = transactions.wallet_id and w.user_id = (select auth.uid())
    ))
    and (to_wallet_id is null or exists (
      select 1 from public.wallets w
      where w.id = transactions.to_wallet_id and w.user_id = (select auth.uid())
    ))
    and (type <> 'transfer'::text or (wallet_id is not null and to_wallet_id is not null and wallet_id <> to_wallet_id))
  );
alter policy transactions_delete on public.transactions
  using ((select auth.uid()) = user_id);
