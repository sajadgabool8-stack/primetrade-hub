-- PrimeTrade compatibility migration. Review on a database backup before applying.
-- Adds canonical fields without dropping or renaming existing data.
alter table public.referral_bonuses add column if not exists user_id uuid references public.profiles(id) on delete set null;
alter table public.referral_bonuses add column if not exists referral_id bigint references public.referrals(id) on delete set null;
alter table public.payment_accounts add column if not exists iban text;
alter table public.payment_accounts add column if not exists qr_code text;
alter table public.payment_accounts add column if not exists bonus_percent numeric(8,3) not null default 0;
alter table public.payment_accounts add column if not exists bonus_amount numeric(18,2) not null default 0;
alter table public.payment_accounts add column if not exists limit_date date;
alter table public.withdrawals add column if not exists account_holder_name text;
alter table public.withdrawals add column if not exists tax_percent numeric(8,3) not null default 0;
alter table public.withdrawals add column if not exists tax_amount numeric(18,2) not null default 0;
alter table public.withdrawals add column if not exists net_amount numeric(18,2);
alter table public.deposits add column if not exists bonus_percent numeric(8,3) not null default 0;
alter table public.deposits add column if not exists bonus_amount numeric(18,2) not null default 0;

-- Backfill referral_bonuses.user_id using whichever legacy column naming exists.
do $$
declare has_referral_id boolean; has_referralid boolean; has_referrer_id boolean; has_referrerid boolean;
begin
  select exists(select 1 from information_schema.columns where table_schema='public' and table_name='referral_bonuses' and column_name='referralid') into has_referralid;
  select exists(select 1 from information_schema.columns where table_schema='public' and table_name='referral_bonuses' and column_name='referrerid') into has_referrerid;
  if has_referralid then
    execute 'update public.referral_bonuses b set referral_id=b.referralid where b.referral_id is null';
  end if;
  if has_referrerid then
    execute 'update public.referral_bonuses b set user_id=b.referrerid where b.user_id is null';
  end if;
  update public.referral_bonuses b set user_id=r.referrer_id from public.referrals r where b.user_id is null and b.referral_id=r.id;
end $$;
create index if not exists idx_referral_bonuses_user_status on public.referral_bonuses(user_id,status);
create index if not exists idx_referral_bonuses_referral on public.referral_bonuses(referral_id);

create table if not exists public.support_channels (
  id bigserial primary key,
  channel text not null check(channel in ('whatsapp','telegram','live_support')),
  label text not null,
  contact_value text,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.support_channels enable row level security;
drop policy if exists "support_channels_public_read" on public.support_channels;
create policy "support_channels_public_read" on public.support_channels for select using (is_active=true);

-- Prefer a payment-account-specific bonus when approving a deposit, after explicit admin/user overrides.
create or replace function public.pt_review_deposit(p_deposit_id bigint,p_status text,p_admin_note text default null,p_bonus_percent numeric default null,p_bonus_amount numeric default null)
returns public.deposits language plpgsql security definer set search_path=public as $$
declare v_row public.deposits; v_before numeric(18,2); v_after numeric(18,2); v_profile public.profiles; v_global numeric(8,3); v_account_bonus numeric(8,3); v_pct numeric(8,3); v_bonus numeric(18,2); v_credit numeric(18,2);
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
  select coalesce(bonus_percent,0) into v_account_bonus from public.payment_accounts where id=v_row.payment_account_id;
  v_pct:=greatest(0,least(100,coalesce(p_bonus_percent,v_row.bonus_percent_override,v_profile.deposit_bonus_percent_override,v_account_bonus,v_global,0)));
  v_bonus:=coalesce(p_bonus_amount,round(v_row.amount*v_pct/100,2)); v_credit:=v_row.amount+v_bonus;
  v_before:=coalesce(v_profile.balance,0); v_after:=v_before+v_credit;
  update public.profiles set balance=v_after,updated_at=now() where id=v_row.user_id;
  insert into public.balance_logs(user_id,type,amount,balance_before,balance_after,reference_id,note) values(v_row.user_id,'deposit_credit',v_credit,v_before,v_after,v_row.id,'Deposit plus approved payment-method bonus');
  update public.deposits set bonus_percent=v_pct,bonus_amount=v_bonus,bonus_percent_override=p_bonus_percent where id=p_deposit_id;
 else
  if v_row.payment_account_id is not null then update public.payment_accounts set used_today=greatest(0,coalesce(used_today,0)-v_row.amount),updated_at=now() where id=v_row.payment_account_id and limit_date=timezone('Asia/Karachi',now())::date; end if;
 end if;
 update public.deposits set status=p_status,admin_note=p_admin_note,updated_at=now() where id=p_deposit_id returning * into v_row;
 return v_row;
end; $$;
revoke all on function public.pt_review_deposit(bigint,text,text,numeric,numeric) from public,anon,authenticated;
grant execute on function public.pt_review_deposit(bigint,text,text,numeric,numeric) to service_role;
