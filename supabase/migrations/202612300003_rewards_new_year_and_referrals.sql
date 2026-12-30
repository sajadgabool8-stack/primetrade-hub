-- PrimeTrade consolidated rewards and New Year campaign.
-- Apply after 202612300001_primetrade_compatibility_and_ui.sql and
-- 202612300002_order_limits_and_settlement.sql. No payment_accounts schema changes.

create table if not exists public.deposit_bonus_campaigns (
  id bigint primary key default 1 check (id = 1),
  campaign_name text not null default 'New Year 2027',
  is_active boolean not null default true,
  starts_at timestamptz not null default '2027-01-01 00:00:00+05',
  ends_at timestamptz not null default '2027-02-01 00:00:00+05',
  tier1_min numeric(18,2) not null default 10000,
  tier1_max numeric(18,2) not null default 100000,
  tier1_percent numeric(8,3) not null default 10,
  tier2_min numeric(18,2) not null default 100001,
  tier2_max numeric(18,2) not null default 499999,
  tier2_percent numeric(8,3) not null default 15,
  tier3_min numeric(18,2) not null default 500000,
  tier3_max numeric(18,2) not null default 1000000,
  tier3_percent numeric(8,3) not null default 20,
  max_bonus_amount numeric(18,2) not null default 1000000,
  updated_at timestamptz not null default now()
);
insert into public.deposit_bonus_campaigns(id) values(1) on conflict(id) do nothing;

create table if not exists public.user_reward_ledger (
  id bigserial primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  reward_code text not null,
  amount numeric(18,2) not null,
  status text not null default 'credited' check(status in ('waiting','pending','credited','rejected')),
  description text,
  created_at timestamptz not null default now(),
  unique(user_id,reward_code)
);
create index if not exists idx_user_reward_ledger_user on public.user_reward_ledger(user_id,created_at desc);

-- One-time signup reward: credited only when both name and WhatsApp are present.
create or replace function public.pt_issue_signup_reward()
returns trigger language plpgsql security definer set search_path=public as $$
declare v_before numeric(18,2); v_after numeric(18,2);
begin
  if coalesce(trim(new.full_name),'')<>'' and coalesce(trim(new.whatsapp_number),'')<>'' then
    if not exists(select 1 from public.user_reward_ledger where user_id=new.id and reward_code='signup_profile_complete') then
      select coalesce(balance,0) into v_before from public.profiles where id=new.id for update;
      v_after:=v_before+200;
      update public.profiles set balance=v_after,updated_at=now() where id=new.id;
      insert into public.balance_logs(user_id,type,amount,balance_before,balance_after,note)
      values(new.id,'signup_bonus',200,v_before,v_after,'One-time profile completion signup reward');
      insert into public.user_reward_ledger(user_id,reward_code,amount,status,description)
      values(new.id,'signup_profile_complete',200,'credited','Signup reward after full name and WhatsApp completion')
      on conflict(user_id,reward_code) do nothing;
    end if;
  end if;
  return new;
end; $$;
drop trigger if exists trg_pt_signup_reward on public.profiles;
create trigger trg_pt_signup_reward after insert or update of full_name,whatsapp_number on public.profiles
for each row execute function public.pt_issue_signup_reward();

-- Deposit approval is the only point where the deposit and its bonus are credited.
create or replace function public.pt_review_deposit(
  p_deposit_id bigint,
  p_status text,
  p_admin_note text default null,
  p_bonus_percent numeric default null,
  p_bonus_amount numeric default null
)
returns public.deposits language plpgsql security definer set search_path=public as $$
declare
  v_row public.deposits;
  v_profile public.profiles;
  v_before numeric(18,2);
  v_after numeric(18,2);
  v_pct numeric(8,3):=0;
  v_bonus numeric(18,2):=0;
  v_campaign public.deposit_bonus_campaigns;
  v_first_approved boolean:=false;
  v_account_bonus numeric(8,3):=0;
  v_global numeric(8,3):=0;
begin
  if p_status not in ('approved','rejected') then raise exception 'Invalid deposit status'; end if;
  if p_bonus_percent is not null and (p_bonus_percent<0 or p_bonus_percent>100) then raise exception 'Invalid bonus percentage'; end if;
  if p_bonus_amount is not null and p_bonus_amount<0 then raise exception 'Invalid bonus amount'; end if;

  select * into v_row from public.deposits where id=p_deposit_id for update;
  if not found then raise exception 'Deposit not found'; end if;
  if v_row.status<>'pending' then raise exception 'Deposit already reviewed'; end if;

  if p_status='approved' then
    select * into v_profile from public.profiles where id=v_row.user_id for update;
    if not found then raise exception 'Profile not found'; end if;

    select not exists(
      select 1 from public.deposits d
      where d.user_id=v_row.user_id and d.status='approved' and d.id<>v_row.id
    ) into v_first_approved;

    select * into v_campaign from public.deposit_bonus_campaigns where id=1;
    if found and v_campaign.is_active
      and now()>=v_campaign.starts_at and now()<v_campaign.ends_at
      and v_first_approved then
      if v_row.amount between v_campaign.tier1_min and v_campaign.tier1_max then
        v_pct:=v_campaign.tier1_percent;
      elsif v_row.amount between v_campaign.tier2_min and v_campaign.tier2_max then
        v_pct:=v_campaign.tier2_percent;
      elsif v_row.amount between v_campaign.tier3_min and v_campaign.tier3_max then
        v_pct:=v_campaign.tier3_percent;
      end if;
      v_bonus:=least(round(v_row.amount*v_pct/100,2),v_campaign.max_bonus_amount);
    else
      select coalesce(default_deposit_bonus_percent,0) into v_global
      from public.settings order by created_at desc limit 1;
      select coalesce(bonus_percent,0) into v_account_bonus
      from public.payment_accounts where id=v_row.payment_account_id;
      v_pct:=greatest(0,least(100,coalesce(
        p_bonus_percent,v_row.bonus_percent_override,
        v_profile.deposit_bonus_percent_override,v_account_bonus,v_global,0
      )));
      v_bonus:=coalesce(p_bonus_amount,round(v_row.amount*v_pct/100,2));
    end if;

    v_before:=coalesce(v_profile.balance,0);
    v_after:=v_before+v_row.amount+v_bonus;
    update public.profiles set balance=v_after,updated_at=now() where id=v_row.user_id;
    insert into public.balance_logs(user_id,type,amount,balance_before,balance_after,reference_id,note)
    values(v_row.user_id,'deposit_credit',v_row.amount+v_bonus,v_before,v_after,v_row.id,
      case when v_first_approved and v_pct>0 then 'First approved New Year deposit plus campaign bonus'
           else 'Deposit plus approved bonus' end);
    update public.deposits set bonus_percent=v_pct,bonus_amount=v_bonus,
      bonus_percent_override=p_bonus_percent where id=p_deposit_id;
    if v_first_approved and v_pct>0 then
      insert into public.user_reward_ledger(user_id,reward_code,amount,status,description)
      values(v_row.user_id,'new_year_first_deposit',v_bonus,'credited','New Year first approved deposit bonus')
      on conflict(user_id,reward_code) do nothing;
    end if;
  else
    if v_row.payment_account_id is not null then
      update public.payment_accounts
      set used_today=greatest(0,coalesce(used_today,0)-v_row.amount),updated_at=now()
      where id=v_row.payment_account_id and limit_date=timezone('Asia/Karachi',now())::date;
    end if;
  end if;

  update public.deposits set status=p_status,admin_note=p_admin_note,updated_at=now()
  where id=p_deposit_id returning * into v_row;
  return v_row;
end; $$;

-- The earlier project migrations declared UUID variants for BIGINT serial IDs.
-- These BIGINT APIs are the canonical signatures for deposits and orders.
revoke all on function public.pt_review_deposit(bigint,text,text,numeric,numeric) from public,anon,authenticated;
grant execute on function public.pt_review_deposit(bigint,text,text,numeric,numeric) to service_role;

-- Default referral tiers; preserve existing admin values when a row already exists.
insert into public.referral_settings(
  min_referrals_tier1,percent_tier1,min_referrals_tier2,percent_tier2,
  min_referrals_tier3,percent_tier3,required_completed_orders,is_active
)
select 1,2,10,3,20,5,2,true
where not exists(select 1 from public.referral_settings);

update public.referral_settings
set min_referrals_tier1=1, percent_tier1=2,
    min_referrals_tier2=10, percent_tier2=3,
    min_referrals_tier3=20, percent_tier3=5,
    required_completed_orders=2, updated_at=now()
where id=(select id from public.referral_settings order by created_at desc limit 1);

-- Refresh referral status and create one pending bonus automatically once conditions are met.
create or replace function public.pt_refresh_referral_eligibility(p_referred_user uuid)
returns void language plpgsql security definer set search_path=public as $$
declare
  v_ref public.referrals;
  v_referrer public.profiles;
  v_rules public.referral_settings;
  v_master boolean;
  v_deposits numeric(18,2);
  v_orders integer;
  v_count integer;
  v_pct numeric(8,3);
  v_bonus numeric(18,2);
begin
  select * into v_ref from public.referrals where referred_id=p_referred_user;
  if not found then return; end if;
  select * into v_referrer from public.profiles where id=v_ref.referrer_id;
  select * into v_rules from public.referral_settings order by created_at desc limit 1;
  select coalesce(is_referral_enabled,true) into v_master from public.settings order by created_at desc limit 1;
  if not coalesce(v_master,true) or not coalesce(v_rules.is_active,true) then return; end if;

  select coalesce(sum(amount),0) into v_deposits from public.deposits
    where user_id=p_referred_user and status='approved';
  select count(*) into v_orders from public.orders
    where user_id=p_referred_user and status='completed';
  select count(*) into v_count from public.referrals where referrer_id=v_ref.referrer_id;

  if v_orders<greatest(2,coalesce(v_rules.required_completed_orders,2))
     or v_deposits<coalesce(v_rules.min_deposit_amount,0) then
    update public.referrals set status='waiting',updated_at=now()
      where id=v_ref.id and status not in ('paid','rejected');
    return;
  end if;

  v_pct:=coalesce(v_referrer.referral_percent_override,
    case when v_count>=greatest(20,coalesce(v_rules.min_referrals_tier3,20)) then v_rules.percent_tier3
         when v_count>=greatest(10,coalesce(v_rules.min_referrals_tier2,10)) then v_rules.percent_tier2
         when v_count>=greatest(1,coalesce(v_rules.min_referrals_tier1,1)) then v_rules.percent_tier1
         else 0 end,0);
  v_bonus:=round(v_deposits*v_pct/100,2);

  update public.referrals set status='eligible',bonus_percent=v_pct,bonus_amount=v_bonus,updated_at=now()
    where id=v_ref.id and status not in ('paid','rejected');
  if not exists(select 1 from public.referral_bonuses where referral_id=v_ref.id) then
    insert into public.referral_bonuses(user_id,referral_id,amount,status,admin_note)
    values(v_ref.referrer_id,v_ref.id,v_bonus,'pending','Automatically waiting for admin approval after qualifying deposit and 2 completed orders');
  else
    update public.referral_bonuses set amount=v_bonus
      where referral_id=v_ref.id and status='pending';
  end if;
end; $$;
revoke all on function public.pt_refresh_referral_eligibility(uuid) from public,anon,authenticated;
grant execute on function public.pt_refresh_referral_eligibility(uuid) to service_role;

-- Existing referral triggers are recreated to guarantee refresh on approved deposits and completed orders.
create or replace function public.pt_referral_deposit_trigger()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.status='approved' and (tg_op='INSERT' or old.status is distinct from new.status) then
    perform public.pt_refresh_referral_eligibility(new.user_id);
  end if;
  return new;
end; $$;
create or replace function public.pt_referral_order_trigger()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.status='completed' and (tg_op='INSERT' or old.status is distinct from new.status) then
    perform public.pt_refresh_referral_eligibility(new.user_id);
  end if;
  return new;
end; $$;
drop trigger if exists trg_pt_referral_deposit_eligibility on public.deposits;
create trigger trg_pt_referral_deposit_eligibility after insert or update of status on public.deposits
for each row execute function public.pt_referral_deposit_trigger();
drop trigger if exists trg_pt_referral_order_eligibility on public.orders;
create trigger trg_pt_referral_order_eligibility after insert or update of status on public.orders
for each row execute function public.pt_referral_order_trigger();
