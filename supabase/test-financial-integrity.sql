-- STAGING ONLY. Run after SETUP-FULL and migration-financial-integrity.
-- Every fixture and mutation is rolled back. Requires SQL editor admin privileges.
begin;
select set_config('zheabraa.test_a', gen_random_uuid()::text, true);
select set_config('zheabraa.test_b', gen_random_uuid()::text, true);
insert into auth.users(id,email) values
  (current_setting('zheabraa.test_a')::uuid, current_setting('zheabraa.test_a') || '@example.invalid'),
  (current_setting('zheabraa.test_b')::uuid, current_setting('zheabraa.test_b') || '@example.invalid');
set local role authenticated;
select set_config('request.jwt.claim.sub', current_setting('zheabraa.test_a'), true);
insert into public.wallets(id,user_id,name) values ('test-wallet', auth.uid(), 'Test wallet');
select public.zheabraa_create_month('{"id":"2099-01","label":"Test"}', '[{"id":"test-goal","name":"Goal","budget_amount":60,"saved_amount":40,"goal_amount":100}]');
select public.zheabraa_save_goal('2099-01','test-withdraw','test-goal','test-wallet',100,'withdraw','2099-01-01','Test withdrawal',1);
do $$ begin
  if (select from_saved_amount from public.transactions where id='test-withdraw') is distinct from 40 then raise exception 'Withdrawal split differs'; end if;
  if (select saved_amount + budget_amount from public.categories where id='test-goal') is distinct from 0 then raise exception 'Balance mismatch'; end if;
  begin
    perform public.zheabraa_save_goal('2099-01','test-overdraw','test-goal','test-wallet',1,'withdraw','2099-01-01','Test overdraw',2);
    raise exception 'Unexpected successful overdraw';
  exception when raise_exception then
    if sqlerrm = 'Unexpected successful overdraw' then raise; end if;
  end;
  if exists (select 1 from public.transactions where id='test-overdraw') then raise exception 'Partial write'; end if;
end $$;
select set_config('request.jwt.claim.sub', current_setting('zheabraa.test_b'), true);
do $$ begin
  if exists (select 1 from public.wallets where id='test-wallet') then raise exception 'RLS leak'; end if;
  if exists (select 1 from public.transactions where id='test-withdraw') then raise exception 'RLS leak'; end if;
  begin
    insert into public.wallets(id,user_id,name) values ('test-cross-user',current_setting('zheabraa.test_a')::uuid,'Forbidden');
    raise exception 'Cross-account insert succeeded';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
rollback;
