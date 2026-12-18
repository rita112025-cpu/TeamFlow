# 04 平台 Admin 後台（`/admin`）

## 1. 目標與範圍

**要做**

- 只有 `profiles.is_platform_admin = true` 的使用者可進入 `/admin`。
- 總覽：使用者數、workspace 數、各方案訂閱數、付款異常數。
- 使用者列表：搜尋、檢視、**停用 / 恢復**帳號。
- Workspace 列表：搜尋、檢視方案、訂閱狀態、成員數、Owner（唯讀）。
- 管理操作稽核紀錄。

**不做（本規格範圍外）**

- 以他人身分登入（impersonation）。
- 從後台修改 workspace 內容（專案、任務、文件）。
- 從後台刪除使用者或 workspace。
- 從後台授予 / 移除平台管理員（以 SQL 處理，見 §8）。
- 從後台退款或變更 Stripe 訂閱（在 Stripe Dashboard 處理）。

## 2. 現況盤點

| 項目 | 內容 | 位置 |
| --- | --- | --- |
| 管理員旗標 | `profiles.is_platform_admin boolean default false` | `supabase/migrations/20261129000001_init_schema.sql:81` |
| 停用旗標 | `profiles.is_disabled boolean default false`；註解：為 true 時所有 RLS helper 回傳 false | 同檔 `:83` |
| 欄位權限 | 使用者只能更新 `full_name, avatar_url, locale, theme, last_workspace_id`，不能改這兩個旗標 | `20261129000003_rls_policies.sql:41-43` |
| RLS helper | `is_active_user()`、`workspace_role_of()` 都檢查 `is_disabled = false` | `20261129000002_functions_triggers.sql:23-50` |
| 頁面層 | `requireUser` 遇到停用帳號導向 `/auth/signout?reason=account_disabled` | `src/lib/auth.ts:44-48` |
| 登入回跳 | `/auth/confirm` 驗證後若帳號停用，登出並導向 `/login?error=account_disabled` | `src/app/auth/confirm/route.ts` |
| 設計文件 | 後台頁面先在伺服器端驗證旗標，再用 service role 讀取；停用時設 `is_disabled = true` 並呼叫 Supabase Admin API ban | `docs/DATABASE.md` §4 |
| Service role | `createAdminClient()`，註解寫明 Admin 後台呼叫前必須先確認 `is_platform_admin` | `src/lib/supabase/admin.ts` |
| 路由保護 | `/admin` 已在 middleware `PROTECTED_PREFIXES`（只保證已登入，不檢查管理員） | `src/lib/supabase/middleware.ts:20` |
| Auth Admin API | `@supabase/auth-js` 2.120.0：`auth.admin.updateUserById(id, { ban_duration })`，`ban_duration?: string \| 'none'`；`User.banned_until` 欄位 | `node_modules/@supabase/auth-js/dist/module/lib/types.d.ts:425`、`:505`；`GoTrueAdminApi.d.ts` |
| 頁面 | `src/app/admin/` **不存在** | — |
| Owner 外鍵 | `workspaces.owner_id ... on delete restrict` | `init_schema.sql:116` |
| 轉移 Owner | `transfer_workspace_ownership` 只允許目前 Owner 呼叫 | `functions_triggers.sql:1015` |

## 3. 資料模型

### 3.1 Migration `20261218000012_admin_audit.sql`（提案）

```sql
-- 設計示意，尚未執行
create table public.admin_audit_log (
  id                   bigint generated always as identity primary key,
  actor_id             uuid references public.profiles (id) on delete set null,
  action               text not null check (action in ('user.disabled', 'user.enabled')),
  target_user_id       uuid references public.profiles (id) on delete set null,
  target_workspace_id  uuid references public.workspaces (id) on delete set null,
  -- 例如 {"reason":"...","ban_ok":true,"owned_workspaces":[...]}
  metadata             jsonb not null default '{}'::jsonb,
  created_at           timestamptz not null default now()
);

create index admin_audit_log_created_idx on public.admin_audit_log (created_at desc);
create index admin_audit_log_target_user_idx on public.admin_audit_log (target_user_id, created_at desc);

-- 只有 service role 可存取：啟用 RLS 且不建立任何 policy，並收回一般角色權限
alter table public.admin_audit_log enable row level security;
revoke all on public.admin_audit_log from anon, authenticated;
```

- `action` 用 check 限定，之後新增操作時以新 migration 擴充。
- 不加入 Realtime publication。
- 【待決定 P-D4】稽核紀錄保存期限（目前不設定自動刪除）。

### 3.2 查詢來源

| 資料 | 來源 | 說明 |
| --- | --- | --- |
| 使用者列表 | `public.profiles`（service role） | 有 `email`、`full_name`、旗標、`created_at`；`profiles_email_idx` 支援 `lower(email)` 查詢 |
| 最後登入、ban 狀態 | `auth.admin.getUserById(id)` | 只在使用者詳情頁呼叫，列表不逐筆呼叫 |
| Workspace 列表 | `public.workspaces` join `subscriptions`、`workspace_members(count)`、owner `profiles` | service role |
| 總覽數字 | `count: "exact", head: true` 查詢 | 不新增 RPC |

## 4. API 設計

### 4.1 權限守門：`requirePlatformAdmin`

位置：`src/lib/admin-auth.ts`（新檔，`server-only`）

```ts
export async function requirePlatformAdmin(): Promise<CurrentUser> {
  const current = await requireUser("/admin");          // 未登入 → 登入頁；停用 → 登出
  if (!current.profile.is_platform_admin) notFound();   // 不透露 /admin 存在
  return current;
}
```

- `src/app/admin/layout.tsx` 呼叫一次。
- **每個 Server Action 開頭都要再呼叫一次**：Server Action 可被直接 POST，不經過 layout。
- 所有 admin 頁面 `export const dynamic = "force-dynamic"`，不快取。

### 4.2 Server Actions（`src/app/admin/actions.ts`）

| Action | 輸入 | 處理 | 回傳 |
| --- | --- | --- | --- |
| `disableUser` | `{ userId: uuid, reason: string (1～500) }` | 見 §4.3 | `ActionResult<{ banApplied: boolean }>` |
| `enableUser` | `{ userId: uuid }` | `is_disabled = false` → `updateUserById(id, { ban_duration: "none" })` → 寫稽核 | `ActionResult<{ banCleared: boolean }>` |

### 4.3 停用流程

```mermaid
flowchart TD
    A[disableUser] --> B[requirePlatformAdmin]
    B --> C{zod 驗證}
    C -->|失敗| C1[errors.invalidInput]
    C -->|通過| D{目標是自己}
    D -->|是| D1[errors.cannotDisableSelf]
    D -->|否| E{目標是平台管理員}
    E -->|是| E1[errors.cannotDisableAdmin]
    E -->|否| F[service role：update profiles set is_disabled = true]
    F -->|0 列| F1[errors.userNotFound]
    F -->|成功| G["auth.admin.updateUserById(id, { ban_duration })"]
    G -->|成功| H[寫稽核 ban_ok = true]
    G -->|失敗| I[寫稽核 ban_ok = false，記錄錯誤]
    H --> J["ok({ banApplied: true })"]
    I --> K["ok({ banApplied: false })，畫面提示可重試"]
```

順序理由：

- **先寫 `is_disabled`**：RLS helper 立即對該使用者回傳 false，資料存取馬上被擋。
- **再 ban**：阻止重新登入與換發 token。ban 失敗時，資料存取仍被 RLS 擋下，因此回傳成功但標示 `banApplied: false`，讓管理員重試。
- 既有 access token 在到期前仍可呼叫 Auth API，但所有資料表 RLS 已拒絕（依 `is_disabled` 設計，未實測 token 到期前的實際行為【待驗證 V1】）。

`ban_duration` 值：auth-js 型別為字串，`'none'` 代表解除。長期停用的字串格式（例如以小時表示的長時間）需依 Supabase 官方文件確認【待驗證 V2】。

### 4.4 停用前的影響提示

停用對話框在送出前，以 service role 查詢目標使用者擁有的 workspace（`workspaces.owner_id = 目標`）與其訂閱狀態，列出：

| 影響 | 依據 |
| --- | --- |
| 該使用者擁有的 workspace 將沒有可操作的 Owner：其他成員仍可依角色使用，但只有 Owner 能做的操作（變更方案、刪除 workspace、轉移 Owner）無人可執行 | `permissions.ts` `manageBilling`/`ownWorkspace` 為 owner；`transfer_workspace_ownership` 只允許 Owner 呼叫 |
| 付費訂閱會繼續扣款 | 停用不會呼叫 Stripe |

【待決定 P-D1】是否提供「管理員轉移 Owner」功能（需要新的 service-role 專用 RPC）。本規格先只做提示。

### 4.5 讀取（Server Component 內以 service role 查詢）

| 頁面 | 查詢 | 分頁 |
| --- | --- | --- |
| `/admin` | `profiles` 總數、停用數；`workspaces` 總數；`subscriptions` 依 `plan` 分組數、`status = past_due` 數 | — |
| `/admin/users?q=&page=` | `profiles` `ilike` email 或 full_name；排序 `created_at desc` | 每頁 50，`range()` |
| `/admin/users/[id]` | `profiles` + `getUserById` + 該使用者的 `workspace_members`（含 workspace 名稱、角色）+ 稽核紀錄（最近 20 筆） | — |
| `/admin/workspaces?q=&page=` | `workspaces` `ilike` name 或 slug + `subscriptions` + 成員數 + owner email | 每頁 50 |

搜尋字串需跳脫 `%`、`_`（與 `search_workspace` 相同做法）。

## 5. 頁面與流程

### 5.1 檔案

| 路徑 | 檔案 |
| --- | --- |
| `/admin` | `src/app/admin/layout.tsx`（`requirePlatformAdmin` + 簡易側邊導覽）、`page.tsx` |
| `/admin/users` | `src/app/admin/users/page.tsx` |
| `/admin/users/[id]` | `src/app/admin/users/[id]/page.tsx`、`disable-user-dialog.tsx`（Client） |
| `/admin/workspaces` | `src/app/admin/workspaces/page.tsx` |
| — | `src/app/admin/actions.ts` |

入口：使用者選單在 `is_platform_admin` 時顯示「平台管理」連結（需把旗標從 Server Component 傳入 `UserMenu`）。

### 5.2 存取流程

```mermaid
flowchart TD
    A[請求 /admin/*] --> B{middleware：已登入}
    B -->|否| B1[導向 /login?next=/admin...]
    B -->|是| C[layout：requirePlatformAdmin]
    C --> D{is_disabled}
    D -->|是| D1[導向 /auth/signout]
    D -->|否| E{is_platform_admin}
    E -->|否| E1[404]
    E -->|是| F[Server Component 以 service role 讀取]
    F --> G[渲染頁面；Client 端不接觸 service role]
```

## 6. 錯誤代碼與 i18n

| key | zh-TW |
| --- | --- |
| `admin.title` / `admin.nav.*` | 平台管理 / 總覽、使用者、Workspace |
| `admin.disable` / `admin.enable` | 停用帳號 / 恢復帳號 |
| `admin.disableReason` | 停用原因（會記錄在稽核紀錄） |
| `admin.disableImpact` | 此使用者擁有以下 Workspace，停用後無人能執行 Owner 操作 |
| `admin.banPending` | 帳號已停用，但登入封鎖未完成，請重試 |
| `errors.cannotDisableSelf` | 不能停用自己的帳號 |
| `errors.cannotDisableAdmin` | 不能停用平台管理員 |
| `errors.userNotFound` | 找不到此使用者 |

【待決定 P-D3】後台是否需要中英文雙語；若只給內部使用，可只做 zh-TW，但仍需在 `en.json` 補 key 避免缺字。

## 7. 驗收標準

| # | 條件 | 驗證方式 |
| --- | --- | --- |
| P1 | 一般使用者開 `/admin`、`/admin/users` → 404；未登入 → 導向登入頁 | 手動 |
| P2 | 一般使用者直接 POST 呼叫 `disableUser` → 被拒（404 或 `errors.permissionDenied`），資料庫無變化 | 以瀏覽器 DevTools 重送 action 請求 |
| P3 | 管理員停用 A 後：A 的下一個頁面請求被登出；A 重新登入被拒並顯示停用訊息 | 兩個瀏覽器 |
| P4 | 停用後 A 的既有分頁呼叫 Supabase 讀取資料 → 0 筆 / 被拒 | DevTools |
| P5 | 恢復 A 後可正常登入並看到原本的 workspace | 手動 |
| P6 | 不能停用自己、不能停用其他平台管理員 | 手動 |
| P7 | 每次停用 / 恢復都有一筆 `admin_audit_log`，含 actor、target、reason、`ban_ok` | SQL |
| P8 | `authenticated` 身分查 `admin_audit_log` → 無資料 / 被拒 | SQL |
| P9 | 停用擁有付費 workspace 的使用者時，對話框列出該 workspace 與方案 | 手動 |
| P10 | 使用者搜尋輸入 `%` 不會列出全部 | 手動 |
| P11 | `createAdminClient` 沒有出現在任何 `"use client"` 檔案的 import 鏈中（`server-only` 會讓 build 失敗） | `npm run build` |
| P12 | `typecheck`、`lint`、`build` 通過 | CI / 本機 |

## 8. 營運說明（寫入 `docs/DEPLOYMENT.md`）

授予第一位平台管理員（在 Supabase SQL Editor 以資料庫擁有者身分執行）：

```sql
update public.profiles set is_platform_admin = true where lower(email) = lower('<管理員 email>');
```

## 9. 【待決定】與【待驗證】清單

| # | 問題 | 選項 | 建議 |
| --- | --- | --- | --- |
| P-D1 | 停用 Owner 後 workspace 的處理 | a. 只提示 b. 新增「管理員轉移 Owner」 | 先 a；有實際需求再做 b |
| P-D2 | 能否停用其他平台管理員 | a. 不能 b. 能 | a，避免互相停用；需要時以 SQL 處理 |
| P-D3 | 後台語系 | a. 雙語 b. 只 zh-TW | a，與全站一致 |
| P-D4 | 稽核紀錄保存期限 | a. 永久 b. 定期清除 | a |
| P-D5 | 停用時是否同時取消其付費訂閱 | a. 不取消 b. 取消 | a；在 Stripe Dashboard 人工處理 |
| V1 | 停用後、既有 access token 到期前，Supabase Realtime 既有連線是否仍收到事件 | 實測：停用後觀察 A 已開啟的專案頁 | 實作時驗證並記錄結果 |
| V2 | `ban_duration` 長期停用的字串格式 | 查 Supabase 官方文件並在本機實測 | 實作前確認 |

## 10. Review 檢查重點

- [ ] `requirePlatformAdmin` 在 layout **與每個 Server Action** 都有呼叫。
- [ ] 非管理員看到的是 404，不是「權限不足」。
- [ ] Service role client 只在 `requirePlatformAdmin` 通過後建立。
- [ ] 停用流程順序為「先 `is_disabled`、再 ban、最後稽核」，ban 失敗有明確回報。
- [ ] 不能停用自己 / 其他管理員的檢查在伺服器端。
- [ ] 稽核表沒有任何 RLS policy，且已 revoke `anon`、`authenticated`。
- [ ] 搜尋字串有跳脫 LIKE 萬用字元。
- [ ] 頁面沒有快取（`force-dynamic`），避免顯示過期的停用狀態。
- [ ] 沒有把 `is_platform_admin` 加進使用者可更新的欄位。
