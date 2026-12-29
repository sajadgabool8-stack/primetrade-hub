-- PrimeTrade: UUID-compatible admin review controls for the current project ZIP.
-- Apply this NEW migration once in Supabase SQL Editor. It does not alter payment-account schema or settings; it preserves the existing daily-limit release on rejected deposits.
-- Existing BIGINT functions are intentionally retained; UUID-specific names avoid PostgREST overload ambiguity.

create or replace function public.pt_review_withdrawal_uuid(
  p_withdrawal_id uuid,
  p_status text,
  p_admin_note text default null
)
returns public.withdrawals
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.withdrawals;
  v_before numeric(18,2);
  v_after numeric(18,2);
begin
  if p_status not in ('approved','rejected') then
    raise exception 'Invalid withdrawal status';
  end if;

  select * into v_row
  from public.withdrawals
  where id = p_withdrawal_id
  for update;

  if not found then raise exception 'Withdrawal not found'; end if;
  if v_row.status <> 'pending' then raise exception 'Withdrawal already reviewed'; end if;

  select coalesce(balance,0) into v_before
  from public.profiles
  where id = v_row.user_id
  for update;

  if p_status = 'rejected' then
    v_after := v_before + v_row.amount;
    update public.profiles
      set balance = v_after,
          held_balance = greatest(0,coalesce(held_balance,0)-v_row.amount),
          updated_at = now()
      where id = v_row.user_id;
    insert into public.balance_logs(user_id,type,amount,balance_before,balance_after,reference_id,note)
    values(v_row.user_id,'withdrawal_refund',v_row.amount,v_before,v_after,v_row.id,
           coalesce(p_admin_note,'Rejected; full held amount returned, no tax charged'));
  else
    update public.profiles
      set held_balance = greatest(0,coalesce(held_balance,0)-v_row.amount),
          updated_at = now()
      where id = v_row.user_id;
    insert into public.balance_logs(user_id,type,amount,balance_before,balance_after,reference_id,note)
    values(v_row.user_id,'withdrawal_tax',0,v_before,v_before,v_row.id,
           'Tax: '||coalesce(v_row.tax_amount,0)||'; net payout: '||coalesce(v_row.net_amount,v_row.amount)||'. Admin confirms external payout.');
  end if;

  update public.withdrawals
    set status = p_status, admin_note = p_admin_note, updated_at = now()
    where id = p_withdrawal_id
    returning * into v_row;
  return v_row;
end;
$$;

create or replace function public.pt_review_deposit_uuid(
  p_deposit_id uuid,
  p_status text,
  p_admin_note text default null,
  p_bonus_percent numeric default null,
  p_bonus_amount numeric default null
)
returns public.deposits
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.deposits;
  v_profile public.profiles;
  v_global numeric(8,3);
  v_referral_pct numeric(8,3);
  v_pct numeric(8,3);
  v_bonus numeric(18,2);
  v_before numeric(18,2);
  v_after numeric(18,2);
  v_credit numeric(18,2);
begin
  if p_status not in ('approved','rejected') then raise exception 'Invalid deposit status'; end if;
  if p_bonus_percent is not null and (p_bonus_percent < 0 or p_bonus_percent > 100) then
    raise exception 'Invalid bonus percentage';
  end if;
  if p_bonus_amount is not null and p_bonus_amount < 0 then raise exception 'Invalid bonus amount'; end if;

  select * into v_row from public.deposits where id = p_deposit_id for update;
  if not found then raise exception 'Deposit not found'; end if;
  if v_row.status <> 'pending' then raise exception 'Deposit already reviewed'; end if;

  if p_status = 'approved' then
    select * into v_profile from public.profiles where id = v_row.user_id for update;
    if not found then raise exception 'Profile not found'; end if;

    select coalesce(default_deposit_bonus_percent,0)
      into v_global from public.settings order by created_at desc limit 1;
    select coalesce(bonus_percent_on_deposit,0)
      into v_referral_pct from public.referral_settings order by created_at desc limit 1;

    v_pct := greatest(0,least(100,coalesce(
      p_bonus_percent,
      v_row.bonus_percent_override,
      v_profile.deposit_bonus_percent_override,
      v_row.bonus_percent,
      case when v_profile.referred_by is not null then v_referral_pct else v_global end,
      0
    )));
    -- A supplied fixed bonus takes priority over the percentage calculation.
    v_bonus := coalesce(p_bonus_amount,round(v_row.amount*v_pct/100,2));
    v_credit := v_row.amount + v_bonus;
    v_before := coalesce(v_profile.balance,0);
    v_after := v_before + v_credit;

    update public.profiles set balance = v_after, updated_at = now() where id = v_row.user_id;
    insert into public.balance_logs(user_id,type,amount,balance_before,balance_after,reference_id,note)
    values(v_row.user_id,'deposit_credit',v_credit,v_before,v_after,v_row.id,
           'Deposit amount plus one-time admin-approved bonus');
    update public.deposits
      set bonus_percent = v_pct,
          bonus_amount = v_bonus,
          bonus_percent_override = p_bonus_percent
      where id = p_deposit_id;
  else
    -- Preserve the current project's daily payment-account limit release on rejection.
    if v_row.payment_account_id is not null then
      update public.payment_accounts
        set used_today = greatest(0,coalesce(used_today,0)-v_row.amount), updated_at = now()
        where id = v_row.payment_account_id
          and limit_date = timezone('Asia/Karachi',now())::date;
    end if;
  end if;

  update public.deposits
    set status = p_status, admin_note = p_admin_note, updated_at = now()
    where id = p_deposit_id
    returning * into v_row;
  return v_row;
end;
$$;

create or replace function public.pt_admin_update_order_uuid(
  p_order_id uuid,
  p_status text,
  p_sold_at timestamptz default null
)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders;
  v_before numeric(18,2);
  v_after numeric(18,2);
begin
  if p_status not in ('pending','active','completed','cancelled','rejected') then
    raise exception 'Invalid order status';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;
  if v_order.status in ('completed','cancelled','rejected') and p_status <> v_order.status then
    raise exception 'Terminal order cannot be changed';
  end if;

  if p_status in ('cancelled','rejected') and v_order.refunded_at is null then
    select coalesce(balance,0) into v_before
      from public.profiles where id = v_order.user_id for update;
    v_after := v_before + v_order.amount;
    update public.profiles set balance = v_after, updated_at = now() where id = v_order.user_id;
    insert into public.balance_logs(user_id,type,amount,balance_before,balance_after,reference_id,note)
    values(v_order.user_id,'order_refund',v_order.amount,v_before,v_after,v_order.id,
           'Order cancelled/rejected by admin');
    update public.orders set refunded_at = now() where id = p_order_id;
  elsif p_status = 'completed' and v_order.status <> 'completed' and v_order.sold_at is null then
    select coalesce(balance,0) into v_before
      from public.profiles where id = v_order.user_id for update;
    v_after := v_before + v_order.total_return;
    update public.profiles set balance = v_after, updated_at = now() where id = v_order.user_id;
    insert into public.balance_logs(user_id,type,amount,balance_before,balance_after,reference_id,note)
    values(v_order.user_id,'order_admin_settlement',v_order.total_return,v_before,v_after,v_order.id,
           'Order completed and settled by admin');
  end if;

  update public.orders
    set status = p_status,
        start_time = case when p_status = 'active' and start_time is null then now() else start_time end,
        sold_at = case when p_status = 'completed' then coalesce(p_sold_at,sold_at,now()) else coalesce(p_sold_at,sold_at) end,
        updated_at = now()
    where id = p_order_id
    returning * into v_order;
  return v_order;
end;
$$;

revoke all on function public.pt_review_withdrawal_uuid(uuid,text,text) from public, anon, authenticated;
revoke all on function public.pt_review_deposit_uuid(uuid,text,text,numeric,numeric) from public, anon, authenticated;
revoke all on function public.pt_admin_update_order_uuid(uuid,text,timestamptz) from public, anon, authenticated;
grant execute on function public.pt_review_withdrawal_uuid(uuid,text,text) to service_role;
grant execute on function public.pt_review_deposit_uuid(uuid,text,text,numeric,numeric) to service_role;
grant execute on function public.pt_admin_update_order_uuid(uuid,text,timestamptz) to service_role;
