-- STAGING ONLY. Synthetic data, rolled back. Do not run against the single live database.
begin;
select set_config('zheabraa.virtual_test_user',gen_random_uuid()::text,true);
insert into auth.users(id,email) values (current_setting('zheabraa.virtual_test_user')::uuid,current_setting('zheabraa.virtual_test_user') || '@example.invalid');
set local role authenticated;
select set_config('request.jwt.claim.sub',current_setting('zheabraa.virtual_test_user'),true);
insert into public.wallets(id,user_id,name) values ('virtual-wallet',auth.uid(),'QA wallet');
select public.zheabraa_create_month('{"id":"2099-01","label":"QA"}', '[{"id":"virtual-goal","name":"Goal","budget_amount":7000,"saved_amount":11000,"virtual_saved_amount":7000,"goal_amount":50000}]');
select public.zheabraa_save_goal('2099-01','virtual-withdraw','virtual-goal','virtual-wallet',13000,'withdraw','2099-01-01','QA withdrawal',1);
do $$
begin
  if not exists (select 1 from public.transactions where id='virtual-withdraw' and user_id=auth.uid() and from_saved_amount=4000 and from_virtual_saved_amount=7000 and amount=13000) then raise exception 'Incorrect withdrawal split'; end if;
  if not exists (select 1 from public.categories where id='virtual-goal' and user_id=auth.uid() and saved_amount=0 and virtual_saved_amount=0 and budget_amount=5000) then raise exception 'Incorrect category balances'; end if;
  insert into public.categories(id,user_id,month_id,name,saved_amount,virtual_saved_amount) values ('legacy-goal',auth.uid(),'2099-01','Legacy',7000,null);
  begin
    perform public.zheabraa_save_goal('2099-01','legacy-withdraw','legacy-goal','virtual-wallet',1000,'withdraw','2099-01-01','QA legacy',2);
    raise exception 'Unexpected successful legacy withdrawal';
  exception when raise_exception then
    if sqlerrm = 'Unexpected successful legacy withdrawal' then raise; end if;
  end;
  if exists (select 1 from public.transactions where id='legacy-withdraw') then raise exception 'Unexpected partial write'; end if;
end;
$$;
reset role;
rollback;
