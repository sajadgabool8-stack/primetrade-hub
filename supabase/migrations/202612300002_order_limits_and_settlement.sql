-- PrimeTrade order controls: one active order and five completed orders per user per Pakistan day.
-- Uses the project's existing BIGINT order/product IDs. Payment-account tables/functions are untouched.

create or replace function public.pt_create_order(p_user_id uuid, p_product_id bigint)
returns public.orders
language plpgsql security definer set search_path = public as $$
declare
  v_product public.products;
  v_profile public.profiles;
  v_balance numeric(18,2);
  v_after numeric(18,2);
  v_profit numeric(18,2);
  v_completed_today integer;
  v_active_count integer;
  v_row public.orders;
begin
  -- Serialize purchases/completions for this user to prevent simultaneous orders.
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));

  select * into v_profile from public.profiles where id = p_user_id for update;
  if not found then raise exception 'Profile not found'; end if;

  select count(*) into v_active_count
  from public.orders
  where user_id = p_user_id and status in ('pending','active');
  if v_active_count > 0 then raise exception 'An order is already active. Sell or complete it before buying another product.'; end if;

  select count(*) into v_completed_today
  from public.orders
  where user_id = p_user_id
    and status = 'completed'
    and sold_at is not null
    and (sold_at at time zone 'Asia/Karachi')::date = (now() at time zone 'Asia/Karachi')::date;
  if v_completed_today >= 5 then raise exception 'Daily order limit completed. You can complete up to 5 orders per day.'; end if;

  select * into v_product from public.products where id = p_product_id and is_active = true;
  if not found then raise exception 'Product unavailable'; end if;

  v_balance := coalesce(v_profile.balance,0);
  if v_balance < v_product.price then raise exception 'Insufficient balance'; end if;
  v_after := v_balance - v_product.price;
  v_profit := round(v_product.price * v_product.profit_percent / 100, 2);

  update public.profiles set balance = v_after, updated_at = now() where id = p_user_id;
  insert into public.orders(user_id,product_id,amount,profit_amount,total_return,status,start_time,end_time)
  values(p_user_id,v_product.id,v_product.price,v_profit,v_product.price+v_profit,'active',now(),now()+make_interval(mins=>v_product.duration_minutes))
  returning * into v_row;

  insert into public.balance_logs(user_id,type,amount,balance_before,balance_after,reference_id,note)
  values(p_user_id,'order_purchase',-v_product.price,v_balance,v_after,v_row.id,'Package purchase: '||v_product.name);
  return v_row;
end;
$$;

create or replace function public.pt_sell_order(p_order_id bigint, p_user_id uuid)
returns public.orders
language plpgsql security definer set search_path = public as $$
declare
  v_order public.orders;
  v_before numeric(18,2);
  v_after numeric(18,2);
  v_completed_today integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));
  select * into v_order from public.orders where id=p_order_id and user_id=p_user_id for update;
  if not found then raise exception 'Order not found'; end if;
  if v_order.status <> 'active' then raise exception 'Order is not sellable'; end if;
  if v_order.end_time is null or now() < v_order.end_time then raise exception 'Order timer has not finished'; end if;

  select count(*) into v_completed_today
  from public.orders
  where user_id=p_user_id and status='completed' and sold_at is not null
    and (sold_at at time zone 'Asia/Karachi')::date=(now() at time zone 'Asia/Karachi')::date;
  if v_completed_today >= 5 then raise exception 'Daily order limit completed. You can complete up to 5 orders per day.'; end if;

  select coalesce(balance,0) into v_before from public.profiles where id=p_user_id for update;
  if not found then raise exception 'Profile not found'; end if;
  v_after := v_before + v_order.total_return;
  update public.profiles set balance=v_after,updated_at=now() where id=p_user_id;
  update public.orders set status='completed',sold_at=now(),updated_at=now() where id=p_order_id returning * into v_order;
  insert into public.balance_logs(user_id,type,amount,balance_before,balance_after,reference_id,note)
  values(p_user_id,'order_settlement',v_order.total_return,v_before,v_after,v_order.id,'Order settled after server-side timer completion');
  return v_order;
end;
$$;

-- BIGINT-compatible admin RPC. Admin may complete an order before its timer ends.
create or replace function public.pt_admin_update_order(p_order_id bigint, p_status text, p_sold_at timestamptz default null)
returns public.orders
language plpgsql security definer set search_path = public as $$
declare
  v_order public.orders;
  v_before numeric(18,2);
  v_after numeric(18,2);
  v_completed_today integer;
  v_user_id uuid;
begin
  if p_status not in ('pending','active','completed','cancelled','rejected') then raise exception 'Invalid order status'; end if;
  -- Read owner first, then take the same per-user lock used by user purchase/sell.
  select user_id into v_user_id from public.orders where id=p_order_id;
  if not found then raise exception 'Order not found'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));
  select * into v_order from public.orders where id=p_order_id for update;
  if not found then raise exception 'Order not found'; end if;
  if v_order.status in ('completed','cancelled','rejected') then raise exception 'Terminal order cannot be changed'; end if;

  if p_status='completed' then
    select count(*) into v_completed_today
    from public.orders
    where user_id=v_order.user_id and status='completed' and sold_at is not null
      and (sold_at at time zone 'Asia/Karachi')::date=(now() at time zone 'Asia/Karachi')::date;
    if v_completed_today >= 5 then raise exception 'This user has reached the daily limit of 5 completed orders.'; end if;
    select coalesce(balance,0) into v_before from public.profiles where id=v_order.user_id for update;
    if not found then raise exception 'Profile not found'; end if;
    v_after := v_before + v_order.total_return;
    update public.profiles set balance=v_after,updated_at=now() where id=v_order.user_id;
    insert into public.balance_logs(user_id,type,amount,balance_before,balance_after,reference_id,note)
    values(v_order.user_id,'order_admin_settlement',v_order.total_return,v_before,v_after,v_order.id,'Order completed and settled by admin');
    update public.orders set status='completed',sold_at=coalesce(p_sold_at,now()),updated_at=now() where id=p_order_id returning * into v_order;
    return v_order;
  elsif p_status in ('cancelled','rejected') then
    if v_order.refunded_at is null then
      select coalesce(balance,0) into v_before from public.profiles where id=v_order.user_id for update;
      if not found then raise exception 'Profile not found'; end if;
      v_after := v_before + v_order.amount;
      update public.profiles set balance=v_after,updated_at=now() where id=v_order.user_id;
      insert into public.balance_logs(user_id,type,amount,balance_before,balance_after,reference_id,note)
      values(v_order.user_id,'order_refund',v_order.amount,v_before,v_after,v_order.id,'Order cancelled/rejected by admin');
    end if;
    update public.orders set status=p_status,refunded_at=coalesce(refunded_at,now()),updated_at=now() where id=p_order_id returning * into v_order;
    return v_order;
  end if;

  update public.orders
  set status=p_status,
      start_time=case when p_status='active' and start_time is null then now() else start_time end,
      updated_at=now()
  where id=p_order_id returning * into v_order;
  return v_order;
end;
$$;

revoke all on function public.pt_create_order(uuid,bigint) from public,anon,authenticated;
revoke all on function public.pt_sell_order(bigint,uuid) from public,anon,authenticated;
revoke all on function public.pt_admin_update_order(bigint,text,timestamptz) from public,anon,authenticated;
grant execute on function public.pt_create_order(uuid,bigint) to service_role;
grant execute on function public.pt_sell_order(bigint,uuid) to service_role;
grant execute on function public.pt_admin_update_order(bigint,text,timestamptz) to service_role;
