-- PrimeTrade extended controls. Run after 202612280001_primetrade_core.sql.
-- Back up the Supabase database before applying this migration.
alter table public.profiles add column if not exists admin_note text;
alter table public.profiles add column if not exists tier text not null default 'Standard';
alter table public.profiles add column if not exists referral_percent_override numeric(8,3);
alter table public.profiles add column if not exists withdrawal_tax_percent_override numeric(8,3);
alter table public.profiles add column if not exists deposit_bonus_percent_override numeric(8,3);
alter table public.deposits add column if not exists bonus_percent numeric(8,3) not null default 0;
alter table public.deposits add column if not exists bonus_amount numeric(18,2) not null default 0;
alter table public.withdrawals add column if not exists tax_percent numeric(8,3) not null default 0;
alter table public.withdrawals add column if not exists tax_amount numeric(18,2) not null default 0;
alter table public.withdrawals add column if not exists net_amount numeric(18,2) not null default 0;
alter table public.payment_accounts add column if not exists available_from time;
alter table public.payment_accounts add column if not exists available_until time;
alter table public.payment_accounts add column if not exists limit_date date;
create table if not exists public.admin_audit_logs (
 id bigserial primary key, admin_id uuid references public.profiles(id) on delete set null,
 user_id uuid references public.profiles(id) on delete set null, action text not null,
 details jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
create index if not exists idx_admin_audit_user_date on public.admin_audit_logs(user_id, created_at desc);
-- The withdrawal RPC locks the profile row and enforces one pending request atomically.
alter table public.admin_audit_logs enable row level security;

create or replace function public.pt_create_withdrawal(p_user_id uuid,p_amount numeric,p_payment_method text,p_account_details text)
returns public.withdrawals language plpgsql security definer set search_path=public as $$
declare v_balance numeric(18,2); v_after numeric(18,2); v_row public.withdrawals; v_profile public.profiles; v_tax numeric(8,3); v_tax_amount numeric(18,2); v_net numeric(18,2);
begin
 if p_amount is null or p_amount<=0 then raise exception 'Invalid amount'; end if;
 select * into v_profile from public.profiles where id=p_user_id for update;
 if not found then raise exception 'Profile not found'; end if;
 if exists(select 1 from public.withdrawals where user_id=p_user_id and status='pending') then raise exception 'Pending withdrawal already exists'; end if;
 select coalesce(balance,0) into v_balance from public.profiles where id=p_user_id;
 if v_balance<p_amount then raise exception 'Insufficient balance'; end if;
 select coalesce(v_profile.withdrawal_tax_percent_override,s.withdrawal_tax_percent,0) into v_tax from public.settings s order by s.created_at desc limit 1;
 v_tax:=greatest(0,least(100,coalesce(v_tax,0))); v_tax_amount:=round(p_amount*v_tax/100,2); v_net:=p_amount-v_tax_amount;
 v_after:=v_balance-p_amount;
 update public.profiles set balance=v_after,held_balance=coalesce(held_balance,0)+p_amount,updated_at=now() where id=p_user_id;
 insert into public.withdrawals(user_id,amount,payment_method,account_details,status,tax_percent,tax_amount,net_amount)
 values(p_user_id,p_amount,p_payment_method,p_account_details,'pending',v_tax,v_tax_amount,v_net) returning * into v_row;
 insert into public.balance_logs(user_id,type,amount,balance_before,balance_after,reference_id,note) values(p_user_id,'withdrawal_hold',-p_amount,v_balance,v_after,v_row.id,'Gross withdrawal amount reserved; tax applied only if approved');
 return v_row;
end; $$;

create or replace function public.pt_review_withdrawal(p_withdrawal_id bigint,p_status text,p_admin_note text default null)
returns public.withdrawals language plpgsql security definer set search_path=public as $$
declare v_row public.withdrawals; v_before numeric(18,2); v_after numeric(18,2);
begin
 if p_status not in ('approved','rejected') then raise exception 'Invalid withdrawal status'; end if;
 select * into v_row from public.withdrawals where id=p_withdrawal_id for update;
 if not found then raise exception 'Withdrawal not found'; end if;
 if v_row.status<>'pending' then raise exception 'Withdrawal already reviewed'; end if;
 select coalesce(balance,0) into v_before from public.profiles where id=v_row.user_id for update;
 if p_status='rejected' then
  v_after:=v_before+v_row.amount;
  update public.profiles set balance=v_after,held_balance=greatest(0,coalesce(held_balance,0)-v_row.amount),updated_at=now() where id=v_row.user_id;
  insert into public.balance_logs(user_id,type,amount,balance_before,balance_after,reference_id,note) values(v_row.user_id,'withdrawal_refund',v_row.amount,v_before,v_after,v_row.id,coalesce(p_admin_note,'Rejected; full held amount returned, no tax charged'));
 else
  update public.profiles set held_balance=greatest(0,coalesce(held_balance,0)-v_row.amount),updated_at=now() where id=v_row.user_id;
  insert into public.balance_logs(user_id,type,amount,balance_before,balance_after,reference_id,note) values(v_row.user_id,'withdrawal_tax',0,v_before,v_before,v_row.id,'Tax: '||v_row.tax_amount||'; net payout: '||v_row.net_amount||'. Admin confirms external payout.');
 end if;
 update public.withdrawals set status=p_status,admin_note=p_admin_note,updated_at=now() where id=p_withdrawal_id returning * into v_row;
 return v_row;
end; $$;

create or replace function public.pt_review_deposit(p_deposit_id bigint,p_status text,p_admin_note text default null)
returns public.deposits language plpgsql security definer set search_path=public as $$
declare v_row public.deposits; v_before numeric(18,2); v_after numeric(18,2); v_profile public.profiles; v_global numeric(8,3); v_pct numeric(8,3); v_bonus numeric(18,2); v_credit numeric(18,2);
begin
 if p_status not in ('approved','rejected') then raise exception 'Invalid deposit status'; end if;
 select * into v_row from public.deposits where id=p_deposit_id for update;
 if not found then raise exception 'Deposit not found'; end if;
 if v_row.status<>'pending' then raise exception 'Deposit already reviewed'; end if;
 if p_status='approved' then
  select * into v_profile from public.profiles where id=v_row.user_id for update;
  select coalesce(default_deposit_bonus_percent,0) into v_global from public.settings order by created_at desc limit 1;
  v_pct:=greatest(0,least(100,coalesce(v_profile.deposit_bonus_percent_override,v_global,0)));
  v_bonus:=round(v_row.amount*v_pct/100,2); v_credit:=v_row.amount+v_bonus;
  v_before:=coalesce(v_profile.balance,0); v_after:=v_before+v_credit;
  update public.profiles set balance=v_after,updated_at=now() where id=v_row.user_id;
  insert into public.balance_logs(user_id,type,amount,balance_before,balance_after,reference_id,note) values(v_row.user_id,'deposit_credit',v_credit,v_before,v_after,v_row.id,'Deposit plus approved bonus');
  update public.deposits set bonus_percent=v_pct,bonus_amount=v_bonus where id=p_deposit_id;
 end if;
 update public.deposits set status=p_status,admin_note=p_admin_note,updated_at=now() where id=p_deposit_id returning * into v_row;
 return v_row;
end; $$;

create or replace function public.pt_create_order(p_user_id uuid,p_product_id bigint)
returns public.orders language plpgsql security definer set search_path=public as $$
declare v_product public.products; v_balance numeric(18,2); v_after numeric(18,2); v_profit numeric(18,2); v_row public.orders;
begin
 select * into v_product from public.products where id=p_product_id and is_active=true;
 if not found then raise exception 'Product unavailable'; end if;
 select coalesce(balance,0) into v_balance from public.profiles where id=p_user_id for update;
 if not found then raise exception 'Profile not found'; end if;
 if v_balance<v_product.price then raise exception 'Insufficient balance'; end if;
 v_after:=v_balance-v_product.price; v_profit:=round(v_product.price*v_product.profit_percent/100,2);
 update public.profiles set balance=v_after,updated_at=now() where id=p_user_id;
 insert into public.orders(user_id,product_id,amount,profit_amount,total_return,status,start_time,end_time)
 values(p_user_id,v_product.id,v_product.price,v_profit,v_product.price+v_profit,'active',now(),now()+make_interval(mins=>v_product.duration_minutes)) returning * into v_row;
 insert into public.balance_logs(user_id,type,amount,balance_before,balance_after,reference_id,note) values(p_user_id,'order_purchase',-v_product.price,v_balance,v_after,v_row.id,'Package purchase: '||v_product.name);
 return v_row;
end; $$;

create or replace function public.pt_sell_order(p_order_id bigint,p_user_id uuid)
returns public.orders language plpgsql security definer set search_path=public as $$
declare v_order public.orders; v_before numeric(18,2); v_after numeric(18,2);
begin
 select * into v_order from public.orders where id=p_order_id and user_id=p_user_id for update;
 if not found then raise exception 'Order not found'; end if;
 if v_order.status<>'active' then raise exception 'Order is not sellable'; end if;
 if v_order.end_time is null or now()<v_order.end_time then raise exception 'Order timer has not finished'; end if;
 select coalesce(balance,0) into v_before from public.profiles where id=p_user_id for update;
 v_after:=v_before+v_order.total_return;
 update public.profiles set balance=v_after,updated_at=now() where id=p_user_id;
 update public.orders set status='completed',sold_at=now(),updated_at=now() where id=p_order_id returning * into v_order;
 insert into public.balance_logs(user_id,type,amount,balance_before,balance_after,reference_id,note) values(p_user_id,'order_settlement',v_order.total_return,v_before,v_after,v_order.id,'Order settled after server-side timer completion');
 return v_order;
end; $$;

revoke all on function public.pt_sell_order(bigint,uuid) from public,anon,authenticated;
grant execute on function public.pt_sell_order(bigint,uuid) to service_role;
revoke all on function public.pt_create_withdrawal(uuid,numeric,text,text) from public,anon,authenticated;
grant execute on function public.pt_create_withdrawal(uuid,numeric,text,text) to service_role;
revoke all on function public.pt_review_withdrawal(bigint,text,text) from public,anon,authenticated;
grant execute on function public.pt_review_withdrawal(bigint,text,text) to service_role;
revoke all on function public.pt_review_deposit(bigint,text,text) from public,anon,authenticated;
grant execute on function public.pt_review_deposit(bigint,text,text) to service_role;
revoke all on function public.pt_create_order(uuid,bigint) from public,anon,authenticated;
grant execute on function public.pt_create_order(uuid,bigint) to service_role;

create or replace function public.pt_create_deposit(p_user_id uuid,p_account_id bigint,p_amount numeric,p_transaction_id text,p_screenshot_url text default null)
returns public.deposits language plpgsql security definer set search_path=public as $$
declare v_account public.payment_accounts; v_row public.deposits; v_used numeric(18,2); v_now time;
begin
 if p_amount is null or p_amount<=0 then raise exception 'Invalid amount'; end if;
 select * into v_account from public.payment_accounts where id=p_account_id for update;
 if not found or not v_account.is_active then raise exception 'Invalid payment method'; end if;
 v_now:=timezone('Asia/Karachi',now())::time;
 if v_account.available_from is not null and v_account.available_until is not null and (v_now<v_account.available_from or v_now>v_account.available_until) then raise exception 'Payment account is currently unavailable'; end if;
 if v_account.limit_date is distinct from timezone('Asia/Karachi',now())::date then v_used:=0; else v_used:=coalesce(v_account.used_today,0); end if;
 if coalesce(v_account.daily_limit,0)>0 and v_used+p_amount>v_account.daily_limit then raise exception 'Payment account daily limit completed'; end if;
 update public.payment_accounts set used_today=v_used+p_amount,limit_date=timezone('Asia/Karachi',now())::date,updated_at=now() where id=p_account_id;
 insert into public.deposits(user_id,payment_account_id,payment_method,amount,transaction_id,screenshot_url,status)
 values(p_user_id,p_account_id,v_account.method,p_amount,nullif(trim(p_transaction_id),''),p_screenshot_url,'pending') returning * into v_row;
 return v_row;
end; $$;
revoke all on function public.pt_create_deposit(uuid,bigint,numeric,text,text) from public,anon,authenticated;
grant execute on function public.pt_create_deposit(uuid,bigint,numeric,text,text) to service_role;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('deposit-proofs','deposit-proofs',false,2097152,array['image/jpeg','image/png','image/webp']) on conflict(id) do nothing;

alter table public.deposits add column if not exists bonus_percent_override numeric(8,3);
create or replace function public.pt_review_deposit(p_deposit_id bigint,p_status text,p_admin_note text default null,p_bonus_percent numeric default null,p_bonus_amount numeric default null)
returns public.deposits language plpgsql security definer set search_path=public as $$
declare v_row public.deposits; v_before numeric(18,2); v_after numeric(18,2); v_profile public.profiles; v_global numeric(8,3); v_pct numeric(8,3); v_bonus numeric(18,2); v_credit numeric(18,2);
begin
 if p_status not in ('approved','rejected') then raise exception 'Invalid deposit status'; end if;
 if p_bonus_percent is not null and (p_bonus_percent<0 or p_bonus_percent>100) then raise exception 'Invalid bonus percentage'; end if;
 if p_bonus_amount is not null and p_bonus_amount<0 then raise exception 'Invalid bonus amount'; end if;
 select * into v_row from public.deposits where id=p_deposit_id for update;
 if not found then raise exception 'Deposit not found'; end if;
 if v_row.status<>'pending' then raise exception 'Deposit already reviewed'; end if;
 if p_status='approved' then
  select * into v_profile from public.profiles where id=v_row.user_id for update;
  select coalesce(default_deposit_bonus_percent,0) into v_global from public.settings order by created_at desc limit 1;
  v_pct:=greatest(0,least(100,coalesce(p_bonus_percent,v_row.bonus_percent_override,v_profile.deposit_bonus_percent_override,v_global,0)));
  v_bonus:=coalesce(p_bonus_amount,round(v_row.amount*v_pct/100,2)); v_credit:=v_row.amount+v_bonus;
  v_before:=coalesce(v_profile.balance,0); v_after:=v_before+v_credit;
  update public.profiles set balance=v_after,updated_at=now() where id=v_row.user_id;
  insert into public.balance_logs(user_id,type,amount,balance_before,balance_after,reference_id,note) values(v_row.user_id,'deposit_credit',v_credit,v_before,v_after,v_row.id,'Deposit plus approved bonus');
  update public.deposits set bonus_percent=v_pct,bonus_amount=v_bonus,bonus_percent_override=p_bonus_percent where id=p_deposit_id;
 else
  if v_row.payment_account_id is not null then update public.payment_accounts set used_today=greatest(0,coalesce(used_today,0)-v_row.amount),updated_at=now() where id=v_row.payment_account_id and limit_date=timezone('Asia/Karachi',now())::date; end if;
 end if;
 update public.deposits set status=p_status,admin_note=p_admin_note,updated_at=now() where id=p_deposit_id returning * into v_row;
 return v_row;
end; $$;
revoke all on function public.pt_review_deposit(bigint,text,text,numeric,numeric) from public,anon,authenticated;
grant execute on function public.pt_review_deposit(bigint,text,text,numeric,numeric) to service_role;

-- A referral becomes eligible only after the qualifying deposit and completed-order rules are met.
create or replace function public.pt_refresh_referral_eligibility(p_referred_user uuid)
returns void language plpgsql security definer set search_path=public as $$
declare v_ref public.referrals; v_referrer public.profiles; v_rules public.referral_settings; v_master boolean; v_deposits numeric(18,2); v_orders integer; v_count integer; v_pct numeric(8,3); v_bonus numeric(18,2);
begin
 select * into v_ref from public.referrals where referred_id=p_referred_user;
 if not found then return; end if;
 select * into v_referrer from public.profiles where id=v_ref.referrer_id;
 select * into v_rules from public.referral_settings order by created_at desc limit 1;
 select coalesce(is_referral_enabled,true) into v_master from public.settings order by created_at desc limit 1;
 if not coalesce(v_master,true) or not coalesce(v_rules.is_active,true) then return; end if;
 select coalesce(sum(amount),0) into v_deposits from public.deposits where user_id=p_referred_user and status='approved';
 select count(*) into v_orders from public.orders where user_id=p_referred_user and status='completed';
 select count(*) into v_count from public.referrals where referrer_id=v_ref.referrer_id;
 if v_orders<coalesce(v_rules.required_completed_orders,0) or v_deposits<coalesce(v_rules.min_deposit_amount,0) then return; end if;
 v_pct:=coalesce(v_referrer.referral_percent_override,case when v_count>=coalesce(v_rules.min_referrals_tier3,2147483647) then v_rules.percent_tier3 when v_count>=coalesce(v_rules.min_referrals_tier2,2147483647) then v_rules.percent_tier2 when v_count>=coalesce(v_rules.min_referrals_tier1,0) then v_rules.percent_tier1 else 0 end,0);
 v_bonus:=round(v_deposits*v_pct/100,2);
 update public.referrals set status='eligible',bonus_percent=v_pct,bonus_amount=v_bonus,updated_at=now() where id=v_ref.id;
 if not exists(select 1 from public.referral_bonuses where referral_id=v_ref.id) then insert into public.referral_bonuses(user_id,referral_id,amount,status,admin_note) values(v_ref.referrer_id,v_ref.id,v_bonus,'pending','Automatically marked eligible after deposit/order requirements'); end if;
end; $$;
create or replace function public.pt_referral_deposit_trigger() returns trigger language plpgsql security definer set search_path=public as $$ begin if tg_op='INSERT' then if new.status='approved' then perform public.pt_refresh_referral_eligibility(new.user_id); end if; elsif new.status='approved' and old.status is distinct from new.status then perform public.pt_refresh_referral_eligibility(new.user_id); end if; return new; end; $$;
create or replace function public.pt_referral_order_trigger() returns trigger language plpgsql security definer set search_path=public as $$ begin if tg_op='INSERT' then if new.status='completed' then perform public.pt_refresh_referral_eligibility(new.user_id); end if; elsif new.status='completed' and old.status is distinct from new.status then perform public.pt_refresh_referral_eligibility(new.user_id); end if; return new; end; $$;
drop trigger if exists trg_pt_referral_deposit_eligibility on public.deposits;
create trigger trg_pt_referral_deposit_eligibility after insert or update of status on public.deposits for each row execute function public.pt_referral_deposit_trigger();
drop trigger if exists trg_pt_referral_order_eligibility on public.orders;
create trigger trg_pt_referral_order_eligibility after insert or update of status on public.orders for each row execute function public.pt_referral_order_trigger();

-- Preserve sensible payout values for withdrawal requests created by the earlier schema.
update public.withdrawals set net_amount=amount, tax_amount=0, tax_percent=0 where coalesce(net_amount,0)=0 and amount>0;

create or replace function public.pt_admin_update_order(p_order_id bigint,p_status text,p_sold_at timestamptz default null)
returns public.orders language plpgsql security definer set search_path=public as $$
declare v_order public.orders; v_before numeric(18,2); v_after numeric(18,2);
begin
 if p_status not in ('pending','active','completed','cancelled','rejected') then raise exception 'Invalid order status'; end if;
 select * into v_order from public.orders where id=p_order_id for update;
 if not found then raise exception 'Order not found'; end if;
 if v_order.status in ('completed','cancelled','rejected') and p_status<>v_order.status then raise exception 'Terminal order cannot be changed'; end if;
 if p_status in ('cancelled','rejected') and v_order.refunded_at is null then
  select coalesce(balance,0) into v_before from public.profiles where id=v_order.user_id for update;
  v_after:=v_before+v_order.amount;
  update public.profiles set balance=v_after,updated_at=now() where id=v_order.user_id;
  insert into public.balance_logs(user_id,type,amount,balance_before,balance_after,reference_id,note) values(v_order.user_id,'order_refund',v_order.amount,v_before,v_after,v_order.id,'Order cancelled/rejected by admin');
  update public.orders set refunded_at=now() where id=p_order_id;
 elsif p_status='completed' and v_order.status<>'completed' and v_order.sold_at is null then
  select coalesce(balance,0) into v_before from public.profiles where id=v_order.user_id for update;
  v_after:=v_before+v_order.total_return;
  update public.profiles set balance=v_after,updated_at=now() where id=v_order.user_id;
  insert into public.balance_logs(user_id,type,amount,balance_before,balance_after,reference_id,note) values(v_order.user_id,'order_admin_settlement',v_order.total_return,v_before,v_after,v_order.id,'Order completed and settled by admin');
 end if;
 update public.orders set status=p_status,start_time=case when p_status='active' and start_time is null then now() else start_time end,sold_at=case when p_status='completed' then coalesce(p_sold_at,sold_at,now()) else coalesce(p_sold_at,sold_at) end,updated_at=now() where id=p_order_id returning * into v_order;
 return v_order;
end; $$;
revoke all on function public.pt_admin_update_order(bigint,text,timestamptz) from public,anon,authenticated;
grant execute on function public.pt_admin_update_order(bigint,text,timestamptz) to service_role;

revoke all on function public.pt_refresh_referral_eligibility(uuid) from public,anon,authenticated;
revoke all on function public.pt_referral_deposit_trigger() from public,anon,authenticated;
revoke all on function public.pt_referral_order_trigger() from public,anon,authenticated;

alter table public.referral_settings add column if not exists default_referral_percent numeric(8,3) not null default 0;
create or replace function public.pt_refresh_referral_eligibility(p_referred_user uuid)
returns void language plpgsql security definer set search_path=public as $$
declare v_ref public.referrals; v_referrer public.profiles; v_rules public.referral_settings; v_master boolean; v_deposits numeric(18,2); v_orders integer; v_count integer; v_pct numeric(8,3); v_bonus numeric(18,2); v_tier text;
begin
 select * into v_ref from public.referrals where referred_id=p_referred_user;
 if not found then return; end if;
 select * into v_referrer from public.profiles where id=v_ref.referrer_id;
 select * into v_rules from public.referral_settings order by created_at desc limit 1;
 select coalesce(is_referral_enabled,true) into v_master from public.settings order by created_at desc limit 1;
 if not coalesce(v_master,true) or not coalesce(v_rules.is_active,true) then return; end if;
 select coalesce(sum(amount),0) into v_deposits from public.deposits where user_id=p_referred_user and status='approved';
 select count(*) into v_orders from public.orders where user_id=p_referred_user and status='completed';
 select count(*) into v_count from public.referrals where referrer_id=v_ref.referrer_id;
 if v_orders<coalesce(v_rules.required_completed_orders,0) or v_deposits<coalesce(v_rules.min_deposit_amount,0) then return; end if;
 v_tier:=case when v_count>=coalesce(v_rules.min_referrals_tier3,2147483647) then 'Tier 3' when v_count>=coalesce(v_rules.min_referrals_tier2,2147483647) then 'Tier 2' when v_count>=coalesce(v_rules.min_referrals_tier1,2147483647) then 'Tier 1' else 'Standard' end;
 v_pct:=coalesce(v_referrer.referral_percent_override,case when v_tier='Tier 3' then v_rules.percent_tier3 when v_tier='Tier 2' then v_rules.percent_tier2 when v_tier='Tier 1' then v_rules.percent_tier1 else v_rules.default_referral_percent end,0);
 v_bonus:=round(v_deposits*v_pct/100,2);
 update public.profiles set tier=v_tier,updated_at=now() where id=v_ref.referrer_id;
 update public.referrals set status='eligible',bonus_percent=v_pct,bonus_amount=v_bonus,updated_at=now() where id=v_ref.id;
 if not exists(select 1 from public.referral_bonuses where referral_id=v_ref.id) then insert into public.referral_bonuses(user_id,referral_id,amount,status,admin_note) values(v_ref.referrer_id,v_ref.id,v_bonus,'pending','Automatically marked eligible after deposit/order requirements'); end if;
end; $$;
revoke all on function public.pt_refresh_referral_eligibility(uuid) from public,anon,authenticated;

create or replace function public.pt_review_deposit(p_deposit_id bigint,p_status text,p_admin_note text default null,p_bonus_percent numeric default null,p_bonus_amount numeric default null)
returns public.deposits language plpgsql security definer set search_path=public as $$
declare v_row public.deposits; v_before numeric(18,2); v_after numeric(18,2); v_profile public.profiles; v_global numeric(8,3); v_referral_pct numeric(8,3); v_pct numeric(8,3); v_bonus numeric(18,2); v_credit numeric(18,2);
begin
 if p_status not in ('approved','rejected') then raise exception 'Invalid deposit status'; end if;
 if p_bonus_percent is not null and (p_bonus_percent<0 or p_bonus_percent>100) then raise exception 'Invalid bonus percentage'; end if;
 if p_bonus_amount is not null and p_bonus_amount<0 then raise exception 'Invalid bonus amount'; end if;
 select * into v_row from public.deposits where id=p_deposit_id for update;
 if not found then raise exception 'Deposit not found'; end if;
 if v_row.status<>'pending' then raise exception 'Deposit already reviewed'; end if;
 if p_status='approved' then
  select * into v_profile from public.profiles where id=v_row.user_id for update;
  select coalesce(default_deposit_bonus_percent,0) into v_global from public.settings order by created_at desc limit 1;
  select coalesce(bonus_percent_on_deposit,0) into v_referral_pct from public.referral_settings order by created_at desc limit 1;
  v_pct:=greatest(0,least(100,coalesce(p_bonus_percent,v_row.bonus_percent_override,v_profile.deposit_bonus_percent_override,v_row.bonus_percent,case when v_profile.referred_by is not null then v_referral_pct else v_global end,0)));
  v_bonus:=coalesce(p_bonus_amount,round(v_row.amount*v_pct/100,2)); v_credit:=v_row.amount+v_bonus;
  v_before:=coalesce(v_profile.balance,0); v_after:=v_before+v_credit;
  update public.profiles set balance=v_after,updated_at=now() where id=v_row.user_id;
  insert into public.balance_logs(user_id,type,amount,balance_before,balance_after,reference_id,note) values(v_row.user_id,'deposit_credit',v_credit,v_before,v_after,v_row.id,'Deposit plus approved bonus');
  update public.deposits set bonus_percent=v_pct,bonus_amount=v_bonus,bonus_percent_override=p_bonus_percent where id=p_deposit_id;
 else
  if v_row.payment_account_id is not null then update public.payment_accounts set used_today=greatest(0,coalesce(used_today,0)-v_row.amount),updated_at=now() where id=v_row.payment_account_id and limit_date=timezone('Asia/Karachi',now())::date; end if;
 end if;
 update public.deposits set status=p_status,admin_note=p_admin_note,updated_at=now() where id=p_deposit_id returning * into v_row;
 return v_row;
end; $$;
revoke all on function public.pt_review_deposit(bigint,text,text,numeric,numeric) from public,anon,authenticated;
grant execute on function public.pt_review_deposit(bigint,text,text,numeric,numeric) to service_role;

-- Starter referral defaults based on the requested example tiers; admins can change them in the panel.
alter table public.referral_settings alter column min_referrals_tier1 set default 1;
alter table public.referral_settings alter column percent_tier1 set default 2;
alter table public.referral_settings alter column min_referrals_tier2 set default 10;
alter table public.referral_settings alter column percent_tier2 set default 3;
alter table public.referral_settings alter column min_referrals_tier3 set default 20;
alter table public.referral_settings alter column percent_tier3 set default 5;
alter table public.referral_settings alter column required_completed_orders set default 2;
update public.referral_settings set min_referrals_tier1=1,percent_tier1=2,min_referrals_tier2=10,percent_tier2=3,min_referrals_tier3=20,percent_tier3=5,required_completed_orders=2
where min_referrals_tier1=0 and percent_tier1=0 and min_referrals_tier2=0 and percent_tier2=0 and min_referrals_tier3=0 and percent_tier3=0 and required_completed_orders=0;

create or replace function public.pt_create_deposit(p_user_id uuid,p_account_id bigint,p_amount numeric,p_transaction_id text,p_screenshot_url text default null)
returns public.deposits language plpgsql security definer set search_path=public as $$
declare v_account public.payment_accounts; v_row public.deposits; v_used numeric(18,2); v_now time; v_day date; v_profile public.profiles; v_global numeric(8,3); v_referral_pct numeric(8,3); v_pct numeric(8,3); v_bonus numeric(18,2);
begin
 if p_amount is null or p_amount<=0 then raise exception 'Invalid amount'; end if;
 if nullif(trim(p_transaction_id),'') is null then raise exception 'Transaction ID is required'; end if;
 if nullif(trim(p_screenshot_url),'') is null or position(p_user_id::text||'/' in p_screenshot_url)<>1 then raise exception 'Payment screenshot is required'; end if;
 select * into v_profile from public.profiles where id=p_user_id;
 if not found then raise exception 'Profile not found'; end if;
 select * into v_account from public.payment_accounts where id=p_account_id for update;
 if not found or not v_account.is_active then raise exception 'Invalid payment method'; end if;
 v_now:=timezone('Asia/Karachi',now())::time; v_day:=timezone('Asia/Karachi',now())::date;
 if v_account.available_from is not null and v_account.available_until is not null and (v_now<v_account.available_from or v_now>v_account.available_until) then raise exception 'Payment account is currently unavailable'; end if;
 if v_account.limit_date is distinct from v_day then v_used:=0; else v_used:=coalesce(v_account.used_today,0); end if;
 if coalesce(v_account.daily_limit,0)>0 and v_used+p_amount>v_account.daily_limit then raise exception 'Payment account daily limit completed'; end if;
 update public.payment_accounts set used_today=v_used+p_amount,limit_date=v_day,updated_at=now() where id=p_account_id;
 select coalesce(default_deposit_bonus_percent,0) into v_global from public.settings order by created_at desc limit 1;
 select coalesce(bonus_percent_on_deposit,0) into v_referral_pct from public.referral_settings order by created_at desc limit 1;
 v_pct:=greatest(0,least(100,coalesce(v_profile.deposit_bonus_percent_override,case when v_profile.referred_by is not null then v_referral_pct else v_global end,0)));
 v_bonus:=round(p_amount*v_pct/100,2);
 insert into public.deposits(user_id,payment_account_id,payment_method,amount,transaction_id,screenshot_url,status,bonus_percent,bonus_amount)
 values(p_user_id,p_account_id,v_account.method,p_amount,nullif(trim(p_transaction_id),''),p_screenshot_url,'pending',v_pct,v_bonus) returning * into v_row;
 return v_row;
end; $$;
revoke all on function public.pt_create_deposit(uuid,bigint,numeric,text,text) from public,anon,authenticated;
grant execute on function public.pt_create_deposit(uuid,bigint,numeric,text,text) to service_role;
