# 03 Billing / Stripe 訂閱

## 1. 目標與範圍

**要做**

- Workspace 設定新增「帳單」分頁：目前方案、訂閱狀態、用量與上限、方案比較。
- Owner 可升級（Stripe Checkout）、管理付款方式 / 換方案 / 取消（Stripe Customer Portal）。
- Stripe Webhook 同步訂閱狀態到 `subscriptions` 與 `workspaces.plan`。
- 付款失敗時通知 Owner（站內通知）。

**不做（本規格範圍外）**

- 稅務計算（Stripe Tax）、優惠碼、試用期（見 §9 B-D4）。
- 發票列表頁（由 Customer Portal 提供）。
- 用量計費（metered billing）。
- 多幣別（`src/lib/plans.ts` 只定義美元價格）。

## 2. 現況盤點

### 2.1 資料庫

| 項目 | 內容 | 位置 |
| --- | --- | --- |
| `subscriptions` | 一個 workspace 一列（`workspace_id unique`）；欄位 `stripe_customer_id`、`stripe_subscription_id`（皆 unique）、`stripe_price_id`、`plan`、`interval`、`status`、`current_period_start/end`、`cancel_at_period_end`、`canceled_at` | `20261129000001_init_schema.sql:178` |
| 預設列 | 建立 workspace 時 trigger 寫入 `(plan='free', status='active')` | `20261129000002_functions_triggers.sql:224-246` |
| `stripe_events` | `id text primary key, type, processed_at`；無任何 RLS policy → 只有 service role 可存取 | `init_schema.sql:201`、`rls_policies.sql:164` |
| `workspaces.plan` | `references plan_limits(plan)`；前端不可寫，新建一律強制 `free` | `init_schema.sql:118`、`20261211000005_security_hardening.sql:28-77` |
| `plan_limits` | free 3 專案 / 5 成員 / 500MB；pro 無限 / 20 / 10240MB；team 無限 / 無限 / 102400MB；`anon`、`authenticated` 可讀 | `init_schema.sql:97-106`、`rls_policies.sql:82` |
| 寫入權限 | `subscriptions`、`stripe_events`、`plan_limits` 對 `anon`、`authenticated` revoke insert/update/delete | `rls_policies.sql:62` |
| 讀取權限 | `subscriptions_select_admin`：admin 以上可讀 | `rls_policies.sql:160` |
| 刪除保護 | 有 `plan <> 'free'`、`status in (active, trialing, past_due, unpaid)` 且未設 `cancel_at_period_end` 的訂閱時，不可刪 workspace（`billing:active_subscription`） | `security_hardening.sql:85-107` |
| 上限檢查 | 專案：只計 `status='active'`；成員：`workspace_members` 數；邀請：成員數 + 未過期且有 email 的待接受邀請；儲存：`storage.objects` 實際大小 | `functions_triggers.sql:249-404`、`security_hardening.sql:150-180` |
| 通知類型 | `notification_type` 已有 `'billing'`；目前沒有任何 trigger 產生此類通知 | `init_schema.sql:51`；grep 只在此處出現 |
| 降級策略（文件） | 降回 Free 後超量的專案 / 成員保留，但無法再新增 | `docs/DATABASE.md` §3.2 |

### 2.2 應用程式

| 項目 | 內容 | 位置 |
| --- | --- | --- |
| `stripe` 套件 | lockfile `17.7.0`；SDK 內建 API 版本 `2025-02-24.acacia`（`stripe/cjs/apiVersion.js`）；此版本 `Subscription` 型別仍有 `current_period_end`（`types/Subscriptions.d.ts:90`） | `package-lock.json` |
| 環境變數 | `STRIPE_SECRET_KEY`、`STRIPE_WEBHOOK_SECRET`、`STRIPE_PRICE_{PRO,TEAM}_{MONTHLY,YEARLY}`，`getStripeEnv()` lazy 驗證 | `src/lib/env.ts`、`.env.example` |
| 方案定義 | `PLANS`、`PLAN_ORDER`；Pro $12/月、$120/年；Team $29/月、$290/年 | `src/lib/plans.ts` |
| 權限常數 | `viewBilling: "admin"`、`manageBilling: "owner"` | `src/lib/permissions.ts:42-44` |
| Middleware | `api/stripe/webhook` 已排除在 session 刷新之外 | `src/middleware.ts:16` |
| `useSubscription` | 讀取 `subscriptions`；`hasActivePaidSubscription` 與 DB 刪除保護條件一致 | `src/hooks/queries/use-subscription.ts` |
| 設定分頁 | 目前只有「一般」「成員」；註解寫「第 7 步會加入『帳單』分頁」 | `src/app/w/[slug]/settings/settings-nav.tsx:14-17`、`layout.tsx:3` |
| 通知文字 | `billing` 類型 → 「帳務提醒：請檢查訂閱與付款方式」，連到 `/w/{slug}/settings` | `src/components/notifications/use-notification-text.ts:78-79` |
| Service role client | `createAdminClient()`，註解列出「Stripe webhook 更新 subscriptions / workspaces.plan」為用途之一 | `src/lib/supabase/admin.ts` |
| 首頁定價 | 讀 `PLANS` 顯示三個方案 | `src/app/page.tsx:112-182` |

## 3. 資料模型

### 3.1 不變更的資料表

`subscriptions`、`stripe_events`、`plan_limits`、`workspaces` 結構都足夠，不改欄位。

### 3.2 Migration `20261218000011_billing.sql`（提案）

新增兩支函式：

#### (a) `apply_stripe_event`：Webhook 寫入的唯一入口（service role 專用）

目的：把「事件去重 + 訂閱同步 + workspaces.plan 更新 + 通知」放在**同一個交易**，任何一步失敗就整筆 rollback，Stripe 重送時可以重新處理。

```sql
-- 設計示意，尚未執行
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

  -- workspace 已刪除：保留事件紀錄（避免重送時一直失敗），不寫其他資料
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
```

設計說明：

- 不使用既有 `create_notification`：該函式以 `auth.uid()` 判斷觸發者（service role 呼叫時為 NULL），且已對一般角色 revoke；直接 insert 較明確。
- `workspaces` 加 `for update` 鎖，與 `workspace_limits()` 的鎖一致（`security_hardening.sql` [低] 6），避免同時有上限檢查與方案變更。
- `stripe_customer_id` 用 `coalesce` 保留既有值，避免某些事件沒帶 customer 時被清空。

#### (b) `workspace_usage`：帳單頁顯示用量（admin 以上可呼叫）

```sql
-- 設計示意，尚未執行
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
```

計數規則與上限 trigger 完全相同（§2.1「上限檢查」），畫面數字才會和實際擋下的條件一致。

### 3.3 Stripe 狀態 → 有效方案

| Stripe `subscription.status` | 寫入 `subscriptions.status` | 有效方案 `plan`（同時寫入 `workspaces.plan`） |
| --- | --- | --- |
| `active`、`trialing` | 同值 | 依 price 對應的方案 |
| `past_due` | `past_due` | 【待決定 B-D1】建議：維持付費方案（Stripe 仍在重試扣款） |
| `unpaid`、`paused` | 同值 | 【待決定 B-D1】建議：`free` |
| `canceled`、`incomplete_expired` | 同值 | `free` |
| `incomplete` | `incomplete` | `free`（首次付款尚未完成） |

price → 方案對照只依 `getStripeEnv()` 的 4 個 Price ID；收到不在清單中的 price → 不更新、回 500 並記錄（讓 Stripe 重送，並在 log 中可查）。

## 4. API 設計

### 4.1 共用模組

| 檔案 | 內容 |
| --- | --- |
| `src/lib/stripe/server.ts`（新檔，`server-only`） | `getStripe()`：以 `getStripeEnv().STRIPE_SECRET_KEY` 建立單例；**不指定 `apiVersion`**，使用 SDK 內建版本，升級 SDK 時一併檢查欄位 |
| `src/lib/stripe/prices.ts`（新檔，`server-only`） | `priceIdFor(plan, interval)`、`planForPriceId(priceId) → { plan, interval } \| null` |
| `src/lib/stripe/sync.ts`（新檔，`server-only`） | `toSyncArgs(subscription: Stripe.Subscription)`：依 §3.3 換算後組出 `apply_stripe_event` 參數 |

### 4.2 Server Actions（`src/app/w/[slug]/settings/billing/actions.ts`）

| Action | 輸入 | 權限 | 處理 | 回傳 |
| --- | --- | --- | --- | --- |
| `createCheckoutSession` | `{ workspaceId, plan: 'pro'\|'team', interval: 'month'\|'year' }` | Owner | 見 §4.3 | `ActionResult<{ url: string }>` |
| `createPortalSession` | `{ workspaceId }` | Owner | 讀 `stripe_customer_id`；沒有 → `errors.noBillingAccount`；`billingPortal.sessions.create({ customer, return_url })` | `ActionResult<{ url: string }>` |

權限檢查：以使用者身分的 Supabase client 查 `workspace_members.role`（RLS 下），`role !== 'owner'` → `errors.permissionDenied`。**不可**只依前端傳入的角色。

`return_url` / `success_url` / `cancel_url` 一律由伺服器以 `getSiteUrl()` 與 workspace slug 組成，不接受前端傳入網址。

### 4.3 Checkout 流程細節

1. zod 驗證輸入；`plan` 不可為 `free`。
2. 確認登入、未停用、為 Owner。
3. 以 service role 讀 `subscriptions`（需要 `stripe_customer_id`；admin client 讀取前已完成第 2 步權限檢查）。
4. 若已有有效付費訂閱（`hasActivePaidSubscription` 同條件）→ 回 `errors.alreadySubscribed`，前端改導向 Portal。
5. 沒有 `stripe_customer_id`：
   - `stripe.customers.create({ email: owner email, name: workspace name, metadata: { workspace_id } }, { idempotencyKey: \`ws-customer-${workspaceId}\` })`
   - `update subscriptions set stripe_customer_id = :id where workspace_id = :ws and stripe_customer_id is null`；影響 0 列時重新讀取並使用已存在的值。
6. `stripe.checkout.sessions.create`：

| 參數 | 值 |
| --- | --- |
| `mode` | `subscription` |
| `customer` | 第 5 步的 customer id |
| `line_items` | `[{ price: priceIdFor(plan, interval), quantity: 1 }]` |
| `client_reference_id` | `workspaceId` |
| `subscription_data.metadata` | `{ workspace_id: workspaceId }` |
| `success_url` | `${site}/w/${slug}/settings/billing?checkout=success` |
| `cancel_url` | `${site}/w/${slug}/settings/billing?checkout=canceled` |

7. 回傳 `session.url`，前端 `window.location.assign(url)`。

`?checkout=success` 只用來顯示「付款處理中，稍候更新」提示，**不可**據此修改任何資料；方案變更只由 Webhook 寫入。

### 4.4 Route Handler：`POST /api/stripe/webhook`

檔案：`src/app/api/stripe/webhook/route.ts`

| 項目 | 規格 |
| --- | --- |
| Runtime | `export const runtime = "nodejs"`；`export const dynamic = "force-dynamic"` |
| 原始內容 | `const body = await request.text()`（簽章驗證需要未解析的原始字串） |
| 驗證 | `stripe.webhooks.constructEvent(body, request.headers.get("stripe-signature"), STRIPE_WEBHOOK_SECRET)`；失敗 → `400 { error: "invalid_signature" }` |
| 處理的事件 | `checkout.session.completed`、`customer.subscription.created`、`customer.subscription.updated`、`customer.subscription.deleted`、`invoice.payment_failed` |
| 其他事件 | `200 { received: true, ignored: true }`（不寫 `stripe_events`） |
| 成功 | `200 { received: true, result }` |
| 處理錯誤 | `500`，`console.error` 記錄 event id 與錯誤；Stripe 會重送 |
| 無法對應 workspace | `metadata.workspace_id` 不存在、以 `customer` 反查也查不到時：`200 { received: true, unmatched: true }`，Stripe 不重送；`console.error` 記錄 event id 與 customer id，事件存入待處理清單，事後補上綁定再重播（見 B-D7） |

事件處理：

```mermaid
flowchart TD
    A[POST /api/stripe/webhook] --> B{簽章驗證}
    B -->|失敗| B1[400]
    B -->|成功| C{event.type}
    C -->|其他| C1[200 ignored]
    C -->|checkout.session.completed| D[取 session.subscription id]
    C -->|customer.subscription.*| E[取 subscription id]
    C -->|invoice.payment_failed| F[取 invoice.subscription id + 金額]
    D --> G[stripe.subscriptions.retrieve 取得最新狀態]
    E --> G
    F --> G
    G --> H{metadata.workspace_id 存在}
    H -->|否| H2[以 customer 反查 subscriptions.stripe_customer_id]
    H2 -->|查到| I{price 在 4 個 Price ID 內}
    H2 -->|查不到| H1["200 + log：無法對應 workspace，存入待處理清單（B-D7）"]
    H -->|是| H3{customer 反查結果與 metadata 一致}
    H3 -->|不一致| H4[500 + log：workspace 對應不一致]
    H3 -->|一致或反查無結果| I
    I -->|否| I1[500 + log：未知 price]
    I -->|是| J[依 §3.3 換算有效方案]
    J --> K["rpc apply_stripe_event（單一交易）"]
    K -->|applied / duplicate / workspace_missing| L[200]
    K -->|錯誤| M[500，Stripe 重送]
```

設計重點：

- **一律重新讀取訂閱**（`subscriptions.retrieve`），不直接使用事件 payload 中的訂閱物件。事件可能亂序送達，重新讀取可確保寫入的是當下最新狀態。
- `invoice.payment_failed` 以 `p_sync = true` 同步狀態，並帶 `p_notify_payload = { invoice_id, amount_due, currency, hosted_invoice_url }`。
- `customer.subscription.deleted`：重新讀取會得到 `status = canceled` 的訂閱，依 §3.3 寫成 `free`。
- workspace 對應優先順序：`subscription.metadata.workspace_id` → 以 `customer` 反查 `subscriptions.stripe_customer_id`。metadata 沒有時以 customer 反查，反查成功就照正常流程處理；兩者都查不到時回 200 並記錄，事件存入待處理清單，事後補上綁定再重播（見 B-D7）。這種情況不呼叫 `apply_stripe_event`、不寫入 `stripe_events`，重播時才不會被當成重複事件略過。查不到 workspace 是資料問題，重送同一事件不會變好，所以不用非 2xx；非 2xx 只用於暫時性故障（例如資料庫連不上）。待處理清單的存放方式本規格尚未設計。兩者都有但不一致時以 500 拒絕並記錄（避免錯誤寫入別的 workspace）。

### 4.5 Client 查詢

| Hook | 位置 | 說明 |
| --- | --- | --- |
| `useSubscription` | 既有 | 帳單頁沿用 |
| `useWorkspaceUsage(workspaceId)` | `src/hooks/queries/use-subscription.ts` 新增 | 呼叫 `workspace_usage` RPC；queryKey `queryKeys.usage(workspaceId)` |

**即時更新**：`subscriptions` 目前不在 `supabase_realtime` publication（`20261129000004_storage_realtime.sql:144-155`）。結帳成功回到帳單頁時，前端以 3 秒間隔 refetch `useSubscription`，最多 10 次或方案變更即停止。【待決定 B-D3】是否改為把 `subscriptions` 加入 Realtime。

## 5. 頁面與流程

### 5.1 檔案

| 路徑 | 檔案 |
| --- | --- |
| `/w/{slug}/settings/billing` | `src/app/w/[slug]/settings/billing/page.tsx`（Server Component：非 admin → `notFound()`） |
| — | `src/app/w/[slug]/settings/billing/billing-overview.tsx`（Client） |
| — | `src/app/w/[slug]/settings/billing/actions.ts` |
| 設定分頁 | `settings-nav.tsx` 的 `TABS` 加 `{ path: "/billing", labelKey: "billing" }`，只在 `can("viewBilling")` 時顯示 |

### 5.2 畫面區塊

| 區塊 | Owner | Admin |
| --- | --- | --- |
| 目前方案、計費週期、下次扣款日（`current_period_end`） | 看得到 | 看得到 |
| 狀態提示：`past_due`（付款失敗）、`cancel_at_period_end`（將於 X 日降回 Free） | 看得到 | 看得到 |
| 用量：專案 / 成員（含待接受邀請）/ 儲存空間，對照上限 | 看得到 | 看得到 |
| 方案卡片 + 月付 / 年付切換 | 可按「升級」 | 按鈕停用，提示「只有 Owner 可以變更方案」 |
| 「管理付款與發票」（Portal） | 有 `stripe_customer_id` 時顯示 | 不顯示 |

### 5.3 升級流程

```mermaid
sequenceDiagram
    actor O as Owner
    participant B as 帳單頁
    participant SA as createCheckoutSession
    participant S as Stripe
    participant W as /api/stripe/webhook
    participant DB as Supabase

    O->>B: 選 Pro / 年付，按升級
    B->>SA: { workspaceId, plan, interval }
    SA->>DB: 確認 Owner、讀 subscriptions
    SA->>S: customers.create（首次）/ checkout.sessions.create
    S-->>SA: session.url
    SA-->>B: { url }
    B->>S: 導向 Checkout
    O->>S: 完成付款
    S-->>B: 導回 ?checkout=success（顯示處理中）
    S->>W: checkout.session.completed / customer.subscription.created
    W->>S: subscriptions.retrieve
    W->>DB: rpc apply_stripe_event
    B->>DB: 輪詢 useSubscription，方案變更後更新畫面
```

### 5.4 其他需調整的既有程式

| 檔案 | 調整 |
| --- | --- |
| `src/components/notifications/use-notification-text.ts:79` | `billing` 通知連結改為 `${base}/settings/billing` |
| `src/app/w/[slug]/settings/danger-zone.tsx` | `deleteBlockedByBilling` 說明旁加連結到帳單頁 |
| 專案 / 成員 / 附件的上限錯誤 toast | 【可選】Owner 看到時附「升級方案」連結 |
| `docs/DEPLOYMENT.md` | 新增 Stripe 設定段落（Webhook endpoint、事件清單、Customer Portal 設定） |
| `docs/DATABASE.md` | migration 表格加入新檔 |

## 6. 錯誤代碼與 i18n

新增至 `DB_ERROR_MAP` 或 Action 直接回傳：

| 代碼 / key | zh-TW |
| --- | --- |
| `errors.alreadySubscribed` | 此 Workspace 已有付費訂閱，請從「管理付款與發票」變更方案 |
| `errors.noBillingAccount` | 尚未建立付款資料 |
| `errors.billingUnavailable` | 付款服務暫時無法使用，請稍後再試（Stripe API 錯誤、環境變數缺漏時） |
| `billing.*` | 頁面文字（標題、方案、週期、狀態、用量、按鈕、提示），zh-TW / en 同步 |

## 7. 驗收標準

以 Stripe **測試模式**與 Stripe CLI（`stripe listen --forward-to localhost:3000/api/stripe/webhook`）驗證。

> 測試卡號與 CLI 指令未在本 repo 內驗證，實作時以 Stripe 官方文件為準。

| # | 條件 | 驗證方式 |
| --- | --- | --- |
| B1 | Admin 看得到帳單分頁但無法升級；Member / Viewer 看不到分頁，直接開網址 → 404 | 三種角色手動 |
| B2 | Member 直接呼叫 `createCheckoutSession` → `errors.permissionDenied` | 直接呼叫 action |
| B3 | Owner 以 Stripe 官方文件的成功測試卡（卡號以官方 Testing 文件為準）升級 Pro 月付後：`subscriptions.plan = pro`、`status = active`、`interval = month`、`workspaces.plan = pro` | SQL |
| B4 | 升級後可建立第 4 個專案；邀請第 6 位成員不再被擋 | 手動 |
| B5 | 同一事件重送（Stripe Dashboard 的 Resend，或 Stripe CLI 對應指令，以官方文件為準），`stripe_events` 只有一列、通知不重複 | SQL |
| B6 | 簽章錯誤的請求 → 400，資料庫無變化 | `curl` 送偽造 body |
| B7 | 在 Portal 設定期末取消：`cancel_at_period_end = true`，方案維持 Pro；此時可刪除 workspace（與 `workspaces_before_delete` 一致） | 手動 + SQL |
| B8 | 以 Stripe CLI / Dashboard 讓訂閱立即取消：方案回到 `free`；超量的專案仍可讀寫，但無法新增專案 | 手動 |
| B9 | 付款失敗（使用官方 Testing 文件中「可綁定但扣款失敗」的測試卡，或以 Stripe CLI `trigger` 觸發 `invoice.payment_failed`）：`status = past_due`，Owner 收到 `billing` 通知，點擊進入帳單頁 | 手動 |
| B10 | 已有付費訂閱再呼叫 `createCheckoutSession` → `errors.alreadySubscribed` | 直接呼叫 action |
| B11 | 兩個分頁同時按升級，Stripe 只建立一個 customer | Stripe Dashboard |
| B12 | 未設定 Stripe 環境變數時，帳單頁可開啟但按鈕顯示 `errors.billingUnavailable`；其他功能與 `npm run build` 不受影響 | 移除 `.env.local` 中 Stripe 變數 |
| B13 | Webhook 收到未知 Price ID → 500 並留下 log，資料庫無變化 | Stripe CLI 觸發自訂 price |
| B14 | 用量數字與上限 trigger 擋下的條件一致（例如 Free 有 2 個 active + 1 個 archived 專案，顯示 2/3，可再建 1 個） | 手動 |
| B15 | `apply_stripe_event` 以 `authenticated` 身分呼叫被拒（permission denied） | SQL |
| B16 | `typecheck`、`lint`、`build` 通過；中英文無缺 key | CI / 本機 |

## 8. 部署需求（需另外在 Stripe Dashboard 完成）

| 項目 | 內容 |
| --- | --- |
| Products / Prices | Pro、Team 各月付 / 年付共 4 個 Price，金額與 `src/lib/plans.ts` 一致 |
| Webhook endpoint | `https://<網域>/api/stripe/webhook`，訂閱 §4.4 的 5 種事件，取得 `whsec_` |
| Customer Portal | 開啟：更新付款方式、檢視發票、取消訂閱（期末取消）；【待決定 B-D2】是否開啟方案切換 |
| Vercel 環境變數 | `.env.example` 的 Stripe 區塊 |

## 9. 【待決定】清單

| # | 問題 | 選項 | 建議 |
| --- | --- | --- | --- |
| B-D1 | `past_due` / `unpaid` / `paused` 的有效方案 | 見 §3.3 | `past_due` 維持付費；`unpaid`、`paused` 降為 free |
| B-D2 | Pro ↔ Team、月 ↔ 年 切換方式 | a. Customer Portal 方案切換 b. 自建 action（`subscriptions.update`） | a：程式量少，按比例計費由 Stripe 處理 |
| B-D3 | 結帳後畫面更新方式 | a. 輪詢 b. `subscriptions` 加入 Realtime publication | a：不需改 publication |
| B-D4 | 是否提供試用期 | a. 不提供 b. `subscription_data.trial_period_days` | a |
| B-D5 | Owner 轉移後，Stripe customer 的 email 是否同步為新 Owner | a. 不同步（Portal 可自行改） b. 轉移時更新 | a，先記錄為已知行為 |
| B-D6 | 降級後超量資源的處理 | 沿用 `docs/DATABASE.md` §3.2：保留、不可新增 | 沿用 |
| B-D7 | Webhook 無法對應 workspace（metadata 沒有、customer 反查也查不到）時回哪個狀態碼 | a. 2xx（例如 `200 { received: true, unmatched: true }`），Stripe 不重送，只靠記錄人工處理 b. 非 2xx，Stripe 會重送 | **已定 a**（Rita，2026-12-18）：記錄並存入待處理清單，補綁定後重播；非 2xx 只用於暫時性故障 |

## 10. Review 檢查重點

- [ ] Webhook 使用 `request.text()` 取原始 body，且簽章驗證在任何資料處理之前。
- [ ] Webhook 只透過 `apply_stripe_event` 寫入，不直接 `update subscriptions` / `workspaces`。
- [ ] 一律以 `subscriptions.retrieve` 取得最新狀態，不信任事件 payload 中的訂閱物件。
- [ ] workspace 對應有雙重確認（metadata 與 customer id），不一致時拒絕。
- [ ] Checkout / Portal 的 URL 全由伺服器組成；`?checkout=success` 不觸發任何寫入。
- [ ] Owner 權限在 Server Action 內以資料庫查詢確認。
- [ ] Service role 只用在 Webhook 與 Owner 檢查之後的讀寫。
- [ ] `apply_stripe_event` 只 grant 給 `service_role`；`workspace_usage` 內有 admin 檢查。
- [ ] `STRIPE_SECRET_KEY`、`STRIPE_WEBHOOK_SECRET` 沒有出現在任何 Client Component 或 `NEXT_PUBLIC_*`。
- [ ] Price → 方案的對照只有一處（`src/lib/stripe/prices.ts`）。
- [ ] 新 migration 不修改既有 migration 檔。
