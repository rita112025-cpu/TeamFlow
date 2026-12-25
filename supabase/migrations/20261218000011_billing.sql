-- =============================================================================
-- TeamFlow migration 000011：Billing（Stripe 訂閱同步與用量）
-- -----------------------------------------------------------------------------
-- 1. apply_stripe_event：Webhook 寫入的唯一入口（只有 service_role 能呼叫）
--    把「事件去重 + 訂閱同步 + workspaces.plan 更新 + 付款失敗通知」放在同一個交易，
--    任何一步失敗就整筆 rollback，Stripe 重送時可以重新處理。
-- 2. workspace_usage：帳單頁顯示用量（admin 以上），計數規則與上限 trigger 一致
-- 3. stripe_unmatched_events：無法對應 workspace 的事件待處理清單（規格 B-D7）
--    補上綁定（subscriptions.stripe_customer_id）後，從 Stripe Dashboard 重送事件即可重播。
-- =============================================================================

-- =============================================================================
-- 1. apply_stripe_event
-- =============================================================================
create or replace function public.apply_stripe_event(
  p_event_id             text,
  p_event_type           text,
  p_workspace_id         uuid,
  -- 以下為從 Stripe API 重新讀取的最新訂閱狀態；p_sync = false 時忽略
  p_sync                 boolean,
  p_customer_id          text,
  p_subscription_id      text,
  p_price_id             text,
  p_plan                 public.plan_tier,          -- 已依狀態換算後的「有效方案」
  p_interval             public.billing_interval,
  p_status               public.subscription_status,
  p_period_start         timestamptz,
  p_period_end           timestamptz,
  p_cancel_at_period_end boolean,
  p_canceled_at          timestamptz,
  -- 付款失敗通知；NULL 代表不發
  p_notify_payload       jsonb
)
returns text   -- 'applied' | 'duplicate' | 'workspace_missing'
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inserted text;
  v_owner    uuid;
begin
  insert into public.stripe_events (id, type) values (p_event_id, p_event_type)
  on conflict (id) do nothing
  returning id into v_inserted;

  if v_inserted is null then
    return 'duplicate';
  end if;

  -- workspace 已刪除：保留事件紀錄（避免重送時一直失敗），不寫其他資料。
  -- 鎖住 workspace 列，與 workspace_limits() 的鎖一致，避免上限檢查與方案變更同時進行。
  select w.owner_id into v_owner from public.workspaces w where w.id = p_workspace_id for update;
  if v_owner is null then
    return 'workspace_missing';
  end if;

  if p_sync then
    update public.subscriptions s set
      stripe_customer_id     = coalesce(p_customer_id, s.stripe_customer_id),
      stripe_subscription_id = p_subscription_id,
      stripe_price_id        = p_price_id,
      plan                   = p_plan,
      interval               = p_interval,
      status                 = p_status,
      current_period_start   = p_period_start,
      current_period_end     = p_period_end,
      cancel_at_period_end   = p_cancel_at_period_end,
      canceled_at            = p_canceled_at
    where s.workspace_id = p_workspace_id;

    update public.workspaces set plan = p_plan where id = p_workspace_id and plan is distinct from p_plan;
  end if;

  if p_notify_payload is not null then
    -- 不用 create_notification：它以 auth.uid() 判斷觸發者，service role 呼叫時為 NULL
    insert into public.notifications (user_id, workspace_id, actor_id, type, payload)
    values (v_owner, p_workspace_id, null, 'billing', p_notify_payload);
  end if;

  return 'applied';
end;
$$;

revoke execute on function public.apply_stripe_event(
  text, text, uuid, boolean, text, text, text, public.plan_tier, public.billing_interval,
  public.subscription_status, timestamptz, timestamptz, boolean, timestamptz, jsonb
) from public, anon, authenticated;
grant execute on function public.apply_stripe_event(
  text, text, uuid, boolean, text, text, text, public.plan_tier, public.billing_interval,
  public.subscription_status, timestamptz, timestamptz, boolean, timestamptz, jsonb
) to service_role;

-- =============================================================================
-- 2. workspace_usage
-- =============================================================================
create or replace function public.workspace_usage(p_workspace_id uuid)
returns table (active_projects integer, members integer, pending_invitations integer, storage_bytes bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_workspace_role(p_workspace_id, 'admin') then
    raise exception 'permission:denied' using errcode = 'P0001';
  end if;

  return query select
    (select count(*)::integer from public.projects p where p.workspace_id = p_workspace_id and p.status = 'active'),
    (select count(*)::integer from public.workspace_members m where m.workspace_id = p_workspace_id),
    (select count(*)::integer from public.workspace_invitations i
       where i.workspace_id = p_workspace_id and i.email is not null
         and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()),
    public.workspace_storage_used(p_workspace_id);
end;
$$;

revoke execute on function public.workspace_usage(uuid) from public, anon;
grant execute on function public.workspace_usage(uuid) to authenticated;

-- =============================================================================
-- 3. 無法對應 workspace 的 Stripe 事件（只有 service role 可存取）
-- =============================================================================
create table public.stripe_unmatched_events (
  event_id         text primary key,
  type             text not null,
  customer_id      text,
  subscription_id  text,
  created_at       timestamptz not null default now()
);

alter table public.stripe_unmatched_events enable row level security;
revoke all on public.stripe_unmatched_events from anon, authenticated;
