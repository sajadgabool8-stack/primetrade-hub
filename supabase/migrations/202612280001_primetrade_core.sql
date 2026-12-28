-- PrimeTrade core schema and atomic wallet operations.
-- Back up your Supabase database before applying. Existing table structures should be reviewed first.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  whatsapp_number text,
  phone text,
  address text,
  referral_code text unique,
  referred_by text,
  role text not null default 'user' check (role in ('user','admin')),
  status text not null default 'active' check (status in ('active','suspended','blocked')),
  balance numeric(18,2) not null default 0 check (balance >= 0),
  held_balance numeric(18,2) not null default 0 check (held_balance >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.products (
  id bigserial primary key,
  name text not null,
  description text,
  price numeric(18,2) not null check (price > 0),
  profit_percent numeric(8,3) not null default 0 check (profit_percent >= 0),
  duration_minutes integer not null default 60 check (duration_minutes > 0),
  image_url text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.payment_accounts (
  id bigserial primary key,
  method text not null,
  account_title text not null,
  account_number text,
  mobile_number text,
  bank_name text,
  network text,
  usdt_address text,
  instructions text,
  daily_limit numeric(18,2) not null default 0,
  used_today numeric(18,2) not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.deposits (
  id bigserial primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  payment_account_id bigint references public.payment_accounts(id) on delete set null,
  payment_method text,
  amount numeric(18,2) not null check (amount > 0),
  transaction_id text,
  screenshot_url text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  admin_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.withdrawals (
  id bigserial primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  amount numeric(18,2) not null check (amount > 0),
  payment_method text,
  account_details text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  admin_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.orders (
  id bigserial primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  product_id bigint not null references public.products(id),
  amount numeric(18,2) not null check (amount > 0),
  profit_amount numeric(18,2) not null default 0,
  total_return numeric(18,2) not null default 0,
  status text not null default 'pending' check (status in ('pending','active','completed','cancelled','rejected')),
  start_time timestamptz,
  end_time timestamptz,
  sold_at timestamptz,
  refunded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.balance_logs (
  id bigserial primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null,
  amount numeric(18,2) not null,
  balance_before numeric(18,2) not null,
  balance_after numeric(18,2) not null,
  reference_id bigint,
  note text,
  created_at timestamptz not null default now()
);

create table if not exists public.referrals (
  id bigserial primary key,
  referrer_id uuid not null references public.profiles(id) on delete cascade,
  referred_id uuid not null unique references public.profiles(id) on delete cascade,
  status text not null default 'pending',
  bonus_percent numeric(8,3) not null default 0,
  bonus_amount numeric(18,2) not null default 0,
  admin_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint referrals_referrer_not_self check (referrer_id <> referred_id)
);

create table if not exists public.referral_bonuses (
  id bigserial primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  referral_id bigint references public.referrals(id) on delete set null,
  amount numeric(18,2) not null default 0,
  status text not null default 'pending' check (status in ('pending','paid','rejected')),
  admin_note text,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.referral_settings (
  id bigserial primary key,
  min_referrals_tier1 integer not null default 0,
  percent_tier1 numeric(8,3) not null default 0,
  min_referrals_tier2 integer not null default 0,
  percent_tier2 numeric(8,3) not null default 0,
  min_referrals_tier3 integer not null default 0,
  percent_tier3 numeric(8,3) not null default 0,
  bonus_percent_on_deposit numeric(8,3) not null default 0,
  required_completed_orders integer not null default 0,
  min_deposit_amount numeric(18,2) not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.settings (
  id bigserial primary key,
  site_name text not null default 'PrimeTrade',
  support_message text default '',
  deposit_instructions text default '',
  withdrawal_instructions text default '',
  order_instructions text default '',
  min_deposit numeric(18,2) not null default 0,
  min_withdrawal numeric(18,2) not null default 0,
  is_deposit_enabled boolean not null default true,
  is_withdrawal_enabled boolean not null default true,
  is_referral_enabled boolean not null default true,
  withdrawal_tax_percent numeric(8,3) not null default 0,
  default_deposit_bonus_percent numeric(8,3) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.support_tickets (
  id bigserial primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  subject text not null,
  status text not null default 'pending',
  priority text not null default 'normal',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.support_messages (
  id bigserial primary key,
  ticket_id bigint not null references public.support_tickets(id) on delete cascade,
  sender_id uuid references public.profiles(id) on delete set null,
  message text not null,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.user_messages (
  id bigserial primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  sender_id uuid references public.profiles(id) on delete set null,
  subject text,
  content text,
  message text,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

-- Bring older installs forward without dropping existing user data.
alter table public.profiles add column if not exists email text;
alter table public.profiles add column if not exists full_name text;
alter table public.profiles add column if not exists whatsapp_number text;
alter table public.profiles add column if not exists phone text;
alter table public.profiles add column if not exists address text;
alter table public.profiles add column if not exists referral_code text;
alter table public.profiles add column if not exists referred_by text;
alter table public.profiles add column if not exists role text not null default 'user';
alter table public.profiles add column if not exists status text not null default 'active';
alter table public.profiles add column if not exists balance numeric(18,2) not null default 0;
alter table public.profiles add column if not exists held_balance numeric(18,2) not null default 0;
alter table public.profiles add column if not exists created_at timestamptz not null default now();
alter table public.profiles add column if not exists updated_at timestamptz not null default now();
alter table public.products add column if not exists name text;
alter table public.products add column if not exists description text;
alter table public.products add column if not exists price numeric(18,2) not null default 1;
alter table public.products add column if not exists profit_percent numeric(8,3) not null default 0;
alter table public.products add column if not exists duration_minutes integer not null default 60;
alter table public.products add column if not exists image_url text;
alter table public.products add column if not exists is_active boolean not null default true;
alter table public.products add column if not exists created_at timestamptz not null default now();
alter table public.products add column if not exists updated_at timestamptz not null default now();
alter table public.deposits add column if not exists payment_account_id bigint;
alter table public.deposits add column if not exists payment_method text;
alter table public.deposits add column if not exists amount numeric(18,2) not null default 0;
alter table public.deposits add column if not exists transaction_id text;
alter table public.deposits add column if not exists screenshot_url text;
alter table public.deposits add column if not exists status text not null default 'pending';
alter table public.deposits add column if not exists admin_note text;
alter table public.deposits add column if not exists created_at timestamptz not null default now();
alter table public.deposits add column if not exists updated_at timestamptz not null default now();
alter table public.withdrawals add column if not exists amount numeric(18,2) not null default 0;
alter table public.withdrawals add column if not exists payment_method text;
alter table public.withdrawals add column if not exists account_details text;
alter table public.withdrawals add column if not exists status text not null default 'pending';
alter table public.withdrawals add column if not exists admin_note text;
alter table public.withdrawals add column if not exists created_at timestamptz not null default now();
alter table public.withdrawals add column if not exists updated_at timestamptz not null default now();
alter table public.orders add column if not exists amount numeric(18,2) not null default 0;
alter table public.orders add column if not exists profit_amount numeric(18,2) not null default 0;
alter table public.orders add column if not exists total_return numeric(18,2) not null default 0;
alter table public.orders add column if not exists status text not null default 'pending';
alter table public.orders add column if not exists start_time timestamptz;
alter table public.orders add column if not exists end_time timestamptz;
alter table public.orders add column if not exists sold_at timestamptz;
alter table public.orders add column if not exists refunded_at timestamptz;
alter table public.orders add column if not exists created_at timestamptz not null default now();
alter table public.orders add column if not exists updated_at timestamptz not null default now();
alter table public.balance_logs add column if not exists type text not null default 'adjustment';
alter table public.balance_logs add column if not exists amount numeric(18,2) not null default 0;
alter table public.balance_logs add column if not exists balance_before numeric(18,2) not null default 0;
alter table public.balance_logs add column if not exists balance_after numeric(18,2) not null default 0;
alter table public.balance_logs add column if not exists reference_id bigint;
alter table public.balance_logs add column if not exists note text;
alter table public.balance_logs add column if not exists created_at timestamptz not null default now();
alter table public.user_messages add column if not exists subject text;
alter table public.user_messages add column if not exists content text;
alter table public.user_messages add column if not exists message text;
alter table public.user_messages add column if not exists is_read boolean not null default false;
alter table public.user_messages add column if not exists created_at timestamptz not null default now();

alter table public.payment_accounts add column if not exists method text;
alter table public.payment_accounts add column if not exists account_title text;
alter table public.payment_accounts add column if not exists account_number text;
alter table public.payment_accounts add column if not exists mobile_number text;
alter table public.payment_accounts add column if not exists bank_name text;
alter table public.payment_accounts add column if not exists network text;
alter table public.payment_accounts add column if not exists usdt_address text;
alter table public.payment_accounts add column if not exists instructions text;
alter table public.payment_accounts add column if not exists daily_limit numeric(18,2) not null default 0;
alter table public.payment_accounts add column if not exists used_today numeric(18,2) not null default 0;
alter table public.payment_accounts add column if not exists is_active boolean not null default true;
alter table public.payment_accounts add column if not exists created_at timestamptz not null default now();
alter table public.payment_accounts add column if not exists updated_at timestamptz not null default now();
alter table public.referrals add column if not exists status text not null default 'registered';
alter table public.referrals add column if not exists bonus_percent numeric(8,3) not null default 0;
alter table public.referrals add column if not exists bonus_amount numeric(18,2) not null default 0;
alter table public.referrals add column if not exists admin_note text;
alter table public.referrals add column if not exists created_at timestamptz not null default now();
alter table public.referrals add column if not exists updated_at timestamptz not null default now();
alter table public.referral_bonuses add column if not exists amount numeric(18,2) not null default 0;
alter table public.referral_bonuses add column if not exists status text not null default 'pending';
alter table public.referral_bonuses add column if not exists admin_note text;
alter table public.referral_bonuses add column if not exists paid_at timestamptz;
alter table public.referral_bonuses add column if not exists created_at timestamptz not null default now();
alter table public.referral_settings add column if not exists min_referrals_tier1 integer not null default 0;
alter table public.referral_settings add column if not exists percent_tier1 numeric(8,3) not null default 0;
alter table public.referral_settings add column if not exists min_referrals_tier2 integer not null default 0;
alter table public.referral_settings add column if not exists percent_tier2 numeric(8,3) not null default 0;
alter table public.referral_settings add column if not exists min_referrals_tier3 integer not null default 0;
alter table public.referral_settings add column if not exists percent_tier3 numeric(8,3) not null default 0;
alter table public.referral_settings add column if not exists bonus_percent_on_deposit numeric(8,3) not null default 0;
alter table public.referral_settings add column if not exists required_completed_orders integer not null default 0;
alter table public.referral_settings add column if not exists min_deposit_amount numeric(18,2) not null default 0;
alter table public.referral_settings add column if not exists is_active boolean not null default true;
alter table public.referral_settings add column if not exists created_at timestamptz not null default now();
alter table public.referral_settings add column if not exists updated_at timestamptz not null default now();
alter table public.settings add column if not exists site_name text not null default 'PrimeTrade';
alter table public.settings add column if not exists support_message text default '';
alter table public.settings add column if not exists deposit_instructions text default '';
alter table public.settings add column if not exists withdrawal_instructions text default '';
alter table public.settings add column if not exists order_instructions text default '';
alter table public.settings add column if not exists min_deposit numeric(18,2) not null default 0;
alter table public.settings add column if not exists min_withdrawal numeric(18,2) not null default 0;
alter table public.settings add column if not exists is_deposit_enabled boolean not null default true;
alter table public.settings add column if not exists is_withdrawal_enabled boolean not null default true;
alter table public.settings add column if not exists is_referral_enabled boolean not null default true;
alter table public.settings add column if not exists withdrawal_tax_percent numeric(8,3) not null default 0;
alter table public.settings add column if not exists default_deposit_bonus_percent numeric(8,3) not null default 0;
alter table public.settings add column if not exists created_at timestamptz not null default now();
alter table public.settings add column if not exists updated_at timestamptz not null default now();
alter table public.support_tickets add column if not exists subject text;
alter table public.support_tickets add column if not exists status text not null default 'pending';
alter table public.support_tickets add column if not exists priority text not null default 'normal';
alter table public.support_tickets add column if not exists created_at timestamptz not null default now();
alter table public.support_tickets add column if not exists updated_at timestamptz not null default now();
alter table public.support_messages add column if not exists message text;
alter table public.support_messages add column if not exists is_admin boolean not null default false;
alter table public.support_messages add column if not exists created_at timestamptz not null default now();

create index if not exists idx_deposits_user_created on public.deposits(user_id, created_at desc);
create index if not exists idx_withdrawals_user_created on public.withdrawals(user_id, created_at desc);
create index if not exists idx_orders_user_created on public.orders(user_id, created_at desc);
create index if not exists idx_balance_logs_user_created on public.balance_logs(user_id, created_at desc);
create index if not exists idx_referrals_referrer on public.referrals(referrer_id, created_at desc);
create index if not exists idx_support_tickets_user on public.support_tickets(user_id, created_at desc);
create index if not exists idx_user_messages_user on public.user_messages(user_id, created_at desc);

-- All browser access is blocked. The Vercel API uses the service-role key server-side.
do $$
declare t text;
begin
  foreach t in array array['profiles','products','payment_accounts','deposits','withdrawals','orders','balance_logs','referrals','referral_bonuses','referral_settings','settings','support_tickets','support_messages','user_messages'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

create or replace function public.pt_adjust_balance(
  p_user_id uuid, p_amount numeric, p_type text, p_note text default null, p_reference_id bigint default null
) returns numeric language plpgsql security definer set search_path = public as $$
declare v_before numeric(18,2); v_after numeric(18,2);
begin
  if p_amount is null or p_amount = 0 then raise exception 'Invalid amount'; end if;
  select coalesce(balance,0) into v_before from public.profiles where id = p_user_id for update;
  if not found then raise exception 'Profile not found'; end if;
  v_after := v_before + p_amount;
  if v_after < 0 then raise exception 'Insufficient balance'; end if;
  update public.profiles set balance = v_after, updated_at = now() where id = p_user_id;
  insert into public.balance_logs(user_id,type,amount,balance_before,balance_after,reference_id,note)
  values(p_user_id,p_type,p_amount,v_before,v_after,p_reference_id,p_note);
  return v_after;
end; $$;

create or replace function public.pt_create_withdrawal(
  p_user_id uuid, p_amount numeric, p_payment_method text, p_account_details text
) returns public.withdrawals language plpgsql security definer set search_path = public as $$
declare v_balance numeric(18,2); v_after numeric(18,2); v_row public.withdrawals;
begin
  if p_amount is null or p_amount <= 0 then raise exception 'Invalid amount'; end if;
  select coalesce(balance,0) into v_balance from public.profiles where id=p_user_id for update;
  if not found then raise exception 'Profile not found'; end if;
  if v_balance < p_amount then raise exception 'Insufficient balance'; end if;
  v_after := v_balance - p_amount;
  update public.profiles set balance=v_after, held_balance=coalesce(held_balance,0)+p_amount, updated_at=now() where id=p_user_id;
  insert into public.withdrawals(user_id,amount,payment_method,account_details,status)
  values(p_user_id,p_amount,p_payment_method,p_account_details,'pending') returning * into v_row;
  insert into public.balance_logs(user_id,type,amount,balance_before,balance_after,reference_id,note)
  values(p_user_id,'withdrawal_hold',-p_amount,v_balance,v_after,v_row.id,'Withdrawal request reserved');
  return v_row;
end; $$;

create or replace function public.pt_review_withdrawal(
  p_withdrawal_id bigint, p_status text, p_admin_note text default null
) returns public.withdrawals language plpgsql security definer set search_path = public as $$
declare v_row public.withdrawals; v_before numeric(18,2); v_after numeric(18,2);
begin
  if p_status not in ('approved','rejected') then raise exception 'Invalid withdrawal status'; end if;
  select * into v_row from public.withdrawals where id=p_withdrawal_id for update;
  if not found then raise exception 'Withdrawal not found'; end if;
  if v_row.status <> 'pending' then raise exception 'Withdrawal already reviewed'; end if;
  select coalesce(balance,0) into v_before from public.profiles where id=v_row.user_id for update;
  if p_status='rejected' then
    v_after := v_before + v_row.amount;
    update public.profiles set balance=v_after, held_balance=greatest(0,coalesce(held_balance,0)-v_row.amount), updated_at=now() where id=v_row.user_id;
    insert into public.balance_logs(user_id,type,amount,balance_before,balance_after,reference_id,note)
    values(v_row.user_id,'withdrawal_refund',v_row.amount,v_before,v_after,v_row.id,coalesce(p_admin_note,'Withdrawal rejected; reserved balance returned'));
  else
    update public.profiles set held_balance=greatest(0,coalesce(held_balance,0)-v_row.amount), updated_at=now() where id=v_row.user_id;
    insert into public.balance_logs(user_id,type,amount,balance_before,balance_after,reference_id,note)
    values(v_row.user_id,'withdrawal_paid',0,v_before,v_before,v_row.id,coalesce(p_admin_note,'Withdrawal marked paid by admin'));
  end if;
  update public.withdrawals set status=p_status, admin_note=p_admin_note, updated_at=now() where id=p_withdrawal_id returning * into v_row;
  return v_row;
end; $$;

create or replace function public.pt_review_deposit(
  p_deposit_id bigint, p_status text, p_admin_note text default null
) returns public.deposits language plpgsql security definer set search_path = public as $$
declare v_row public.deposits; v_before numeric(18,2); v_after numeric(18,2);
begin
  if p_status not in ('approved','rejected') then raise exception 'Invalid deposit status'; end if;
  select * into v_row from public.deposits where id=p_deposit_id for update;
  if not found then raise exception 'Deposit not found'; end if;
  if v_row.status <> 'pending' then raise exception 'Deposit already reviewed'; end if;
  if p_status='approved' then
    select coalesce(balance,0) into v_before from public.profiles where id=v_row.user_id for update;
    v_after := v_before + v_row.amount;
    update public.profiles set balance=v_after, updated_at=now() where id=v_row.user_id;
    insert into public.balance_logs(user_id,type,amount,balance_before,balance_after,reference_id,note)
    values(v_row.user_id,'deposit_credit',v_row.amount,v_before,v_after,v_row.id,'Deposit approved by admin');
  end if;
  update public.deposits set status=p_status, admin_note=p_admin_note, updated_at=now() where id=p_deposit_id returning * into v_row;
  return v_row;
end; $$;

create or replace function public.pt_create_order(p_user_id uuid, p_product_id bigint)
returns public.orders language plpgsql security definer set search_path = public as $$
declare v_product public.products; v_balance numeric(18,2); v_after numeric(18,2); v_profit numeric(18,2); v_row public.orders;
begin
  select * into v_product from public.products where id=p_product_id and is_active=true;
  if not found then raise exception 'Product unavailable'; end if;
  select coalesce(balance,0) into v_balance from public.profiles where id=p_user_id for update;
  if not found then raise exception 'Profile not found'; end if;
  if v_balance < v_product.price then raise exception 'Insufficient balance'; end if;
  v_after := v_balance-v_product.price;
  v_profit := round(v_product.price * v_product.profit_percent / 100, 2);
  update public.profiles set balance=v_after, updated_at=now() where id=p_user_id;
  insert into public.orders(user_id,product_id,amount,profit_amount,total_return,status)
  values(p_user_id,v_product.id,v_product.price,v_profit,v_product.price+v_profit,'pending') returning * into v_row;
  insert into public.balance_logs(user_id,type,amount,balance_before,balance_after,reference_id,note)
  values(p_user_id,'order_purchase',-v_product.price,v_balance,v_after,v_row.id,'Package purchase: '||v_product.name);
  return v_row;
end; $$;

create or replace function public.pt_admin_update_order(p_order_id bigint, p_status text, p_sold_at timestamptz default null)
returns public.orders language plpgsql security definer set search_path = public as $$
declare v_order public.orders; v_before numeric(18,2); v_after numeric(18,2);
begin
  if p_status not in ('pending','active','completed','cancelled','rejected') then raise exception 'Invalid order status'; end if;
  select * into v_order from public.orders where id=p_order_id for update;
  if not found then raise exception 'Order not found'; end if;
  if p_status in ('cancelled','rejected') and v_order.refunded_at is null then
    select coalesce(balance,0) into v_before from public.profiles where id=v_order.user_id for update;
    if not found then raise exception 'Profile not found'; end if;
    v_after := v_before + v_order.amount;
    update public.profiles set balance=v_after, updated_at=now() where id=v_order.user_id;
    insert into public.balance_logs(user_id,type,amount,balance_before,balance_after,reference_id,note)
    values(v_order.user_id,'order_refund',v_order.amount,v_before,v_after,v_order.id,'Order cancelled/rejected by admin');
    update public.orders set refunded_at=now() where id=p_order_id;
  end if;
  update public.orders set status=p_status, start_time=case when p_status='active' and start_time is null then now() else start_time end, sold_at=coalesce(p_sold_at,sold_at), updated_at=now() where id=p_order_id returning * into v_order;
  return v_order;
end; $$;

create or replace function public.pt_pay_referral_bonus(p_bonus_id bigint, p_admin_note text default null)
returns public.referral_bonuses language plpgsql security definer set search_path = public as $$
declare v_bonus public.referral_bonuses; v_before numeric(18,2); v_after numeric(18,2);
begin
  select * into v_bonus from public.referral_bonuses where id=p_bonus_id for update;
  if not found then raise exception 'Referral bonus not found'; end if;
  if v_bonus.status='paid' then raise exception 'Referral bonus already paid'; end if;
  if v_bonus.status='rejected' then raise exception 'Rejected referral bonus cannot be paid'; end if;
  select coalesce(balance,0) into v_before from public.profiles where id=v_bonus.user_id for update;
  if not found then raise exception 'Profile not found'; end if;
  v_after := v_before + v_bonus.amount;
  update public.profiles set balance=v_after, updated_at=now() where id=v_bonus.user_id;
  insert into public.balance_logs(user_id,type,amount,balance_before,balance_after,reference_id,note)
  values(v_bonus.user_id,'referral_bonus',v_bonus.amount,v_before,v_after,v_bonus.id,coalesce(p_admin_note,'Referral bonus paid'));
  update public.referral_bonuses set status='paid', admin_note=p_admin_note, paid_at=now() where id=p_bonus_id returning * into v_bonus;
  return v_bonus;
end; $$;

revoke all on function public.pt_adjust_balance(uuid,numeric,text,text,bigint) from public, anon, authenticated;
revoke all on function public.pt_pay_referral_bonus(bigint,text) from public, anon, authenticated;
revoke all on function public.pt_admin_update_order(bigint,text,timestamptz) from public, anon, authenticated;
revoke all on function public.pt_create_withdrawal(uuid,numeric,text,text) from public, anon, authenticated;
revoke all on function public.pt_review_withdrawal(bigint,text,text) from public, anon, authenticated;
revoke all on function public.pt_review_deposit(bigint,text,text) from public, anon, authenticated;
revoke all on function public.pt_create_order(uuid,bigint) from public, anon, authenticated;
grant execute on function public.pt_adjust_balance(uuid,numeric,text,text,bigint) to service_role;
grant execute on function public.pt_pay_referral_bonus(bigint,text) to service_role;
grant execute on function public.pt_admin_update_order(bigint,text,timestamptz) to service_role;
grant execute on function public.pt_create_withdrawal(uuid,numeric,text,text) to service_role;
grant execute on function public.pt_review_withdrawal(bigint,text,text) to service_role;
grant execute on function public.pt_review_deposit(bigint,text,text) to service_role;
grant execute on function public.pt_create_order(uuid,bigint) to service_role;
