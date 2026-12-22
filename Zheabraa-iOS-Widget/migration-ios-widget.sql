-- Zheabraa iOS widget: dedicated, revocable read credential.
-- Run in Supabase SQL Editor using an admin connection, after existing migrations.
-- No modifications to financial records or existing policies.
begin;
create schema if not exists zheabraa_widget_private;
revoke all on schema zheabraa_widget_private from public, anon, authenticated;

create table if not exists zheabraa_widget_private.tokens (
  token_hash bytea primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default pg_catalog.now(),
  expires_at timestamptz not null
);
alter table zheabraa_widget_private.tokens enable row level security;
revoke all on table zheabraa_widget_private.tokens from public, anon, authenticated;
create index if not exists zheabraa_widget_tokens_user_idx on zheabraa_widget_private.tokens(user_id);

-- Only a signed-in Zheabraa user can issue a widget token for their own account.
create or replace function public.zheabraa_widget_issue()
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_token text;
  v_exp timestamptz := pg_catalog.now() + interval '180 days';
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  v_token := pg_catalog.replace(pg_catalog.gen_random_uuid()::text || pg_catalog.gen_random_uuid()::text, '-', '');
  delete from zheabraa_widget_private.tokens where user_id = v_user and expires_at <= pg_catalog.now();
  insert into zheabraa_widget_private.tokens(token_hash, user_id, expires_at)
  values (pg_catalog.sha256(pg_catalog.convert_to(v_token, 'UTF8')), v_user, v_exp);
  return pg_catalog.jsonb_build_object('token', v_token, 'expires_at', v_exp);
end;
$$;

-- Purpose-limited RPC. No user_id argument and no SQL built from input.
-- Exposes only the fields essential to calculate the current widget's monthly totals.
-- No wallet IDs, personal notes, descriptions or auth user info are returned.
create or replace function public.zheabraa_widget_read(p_token text, p_month text)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_user uuid;
  v_month jsonb;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'Widget token invalid or expired' using errcode = '28000';
  end if;
  select t.user_id into v_user
  from zheabraa_widget_private.tokens t
  where t.token_hash = pg_catalog.sha256(pg_catalog.convert_to(p_token, 'UTF8'))
    and t.expires_at > pg_catalog.now();
  if v_user is null then
    raise exception 'Widget token invalid or expired' using errcode = '28000';
  end if;
  if p_month is null or p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then
    raise exception 'Month invalid' using errcode = '22023';
  end if;

  select pg_catalog.jsonb_build_object(
    'id', m.id, 'carryOver', m.carry_over,
    'categories', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', c.id, 'name', c.name, 'budgetAmount', c.budget_amount,
        'goalAmount', c.goal_amount, 'savedAmount', c.saved_amount, 'pocketType', c.pocket_type,
        'color', c.color
      ) order by c.sort_order, c.id)
      from public.categories c where c.user_id = v_user and c.month_id = m.id
    ), '[]'::jsonb),
    'transactions', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', x.id, 'type', x.type, 'amount', x.amount,
        'categoryId', x.category_id, 'recurringTemplateId', x.recurring_template_id,
        'fromSavedAmount', x.from_saved_amount,
        'fromVirtualSavedAmount', to_jsonb(x)->'from_virtual_saved_amount',
        'goalType', coalesce(x.goal_type, case
          when pg_catalog.strpos(x.description, '[goal-deposit]') > 0
            or x.description like 'Menabung ke %' or x.description like 'Setor ke %' then 'deposit'
          when pg_catalog.strpos(x.description, '[goal-withdraw]') > 0
            or x.description like 'Pakai tabungan %' or x.description like 'Tarik tabungan %' then 'withdraw'
          else null end)
      ))
      from public.transactions x where x.user_id = v_user and x.month_id = m.id
    ), '[]'::jsonb)
  ) into v_month
  from public.months m where m.user_id = v_user and m.id = p_month;

  return pg_catalog.jsonb_build_object(
    'month', v_month,
    'templates', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', r.id, 'type', r.type, 'amount', r.amount,
        'categoryId', r.category_id, 'active', r.active, 'skipMonths', r.skip_months,
        'dayOfMonth', r.day_of_month
      ))
      from public.recurring_templates r
      where r.user_id = v_user and r.type = 'bill' and r.active = true and r.category_id is null
    ), '[]'::jsonb)
  );
end;
$$;

-- Token can revoke only itself. It can never write financial tables.
create or replace function public.zheabraa_widget_revoke(p_token text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if p_token is not null and p_token ~ '^[0-9a-f]{64}$' then
    delete from zheabraa_widget_private.tokens
      where token_hash = pg_catalog.sha256(pg_catalog.convert_to(p_token, 'UTF8'));
  end if;
  return true;
end;
$$;

revoke all on function public.zheabraa_widget_issue() from public, anon, authenticated;
revoke all on function public.zheabraa_widget_read(text,text) from public, anon, authenticated;
revoke all on function public.zheabraa_widget_revoke(text) from public, anon, authenticated;
grant execute on function public.zheabraa_widget_issue() to authenticated;
grant execute on function public.zheabraa_widget_read(text,text) to anon, authenticated;
grant execute on function public.zheabraa_widget_revoke(text) to anon, authenticated;
commit;
