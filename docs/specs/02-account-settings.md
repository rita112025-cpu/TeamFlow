# 02 個人帳號設定（`/settings`）

## 1. 目標與範圍

**要做**

- 個人資料：顯示名稱、頭貼（上傳 / 移除）。
- 偏好：語系、主題，並同步到 `profiles`（跨裝置）。
- 帳號安全：變更 Email、變更密碼（Email 登入者）。
- 從任何頁面的使用者選單進入。

**不做（本規格範圍外）**

- 刪除帳號：見 §8 A-D5，需另立規格。
- 連結 / 解除 Google 帳號。
- 通知偏好（目前沒有通知設定資料表）。
- 兩步驟驗證。

## 2. 現況盤點

| 項目 | 內容 | 位置 |
| --- | --- | --- |
| `profiles` 欄位 | `full_name, avatar_url, locale ('zh-TW'\|'en'), theme ('light'\|'dark'\|'system')` | `supabase/migrations/20261129000001_init_schema.sql:73` |
| 使用者可更新欄位 | `full_name, avatar_url, locale, theme, last_workspace_id`；`email`、`is_platform_admin`、`is_disabled` 不可改 | `20261129000003_rls_policies.sql:42-43` |
| RLS | `profiles_update_self`：只能改自己 | `20261129000003_rls_policies.sql:74` |
| Email 同步 | Auth 確認新 Email 後，trigger `handle_user_email_change` 同步到 `profiles.email` | `20261129000002_functions_triggers.sql:205-220` |
| `avatars` bucket | 公開、2 MB、`png/jpeg/webp/gif`、只能寫 `{user_id}/` 資料夾 | `20261129000004_storage_realtime.sql:32`、`:44-59` |
| 上傳工具 | `uploadPublicImage("avatars", folder, file)`、`removePublicImage`、`validateImage` | `src/lib/storage.ts` |
| 語系 | `setLocale` 寫 cookie 並同步 `profiles.locale` | `src/app/actions/preferences.ts` |
| 主題 | 只透過 `next-themes` 切換（`src/components/shared/user-menu.tsx`）；`src/` 內沒有讀寫 `profiles.theme` 的程式碼 | grep 結果 |
| 密碼更新 | `updatePassword` 目前只用於「重設密碼信」流程 | `src/app/(auth)/actions.ts:125` |
| 密碼規則 | 8～72 字元 | `src/lib/validations/auth.ts` |
| Email 驗證連結 | `/auth/confirm` 已接受 `email_change` type | `src/app/auth/confirm/route.ts:15` |
| 本機 Auth 設定 | `enable_confirmations = true`、`double_confirm_changes = true`（新舊信箱都要確認） | `supabase/config.toml:49-50` |
| 雲端 Auth 設定 | `docs/DEPLOYMENT.md` §3 已要求貼上 `email_change.html` 範本；「Secure email change」等雲端開關的實際狀態**無法從 repo 驗證** | — |
| 路由保護 | `/settings` 已在 `PROTECTED_PREFIXES` | `src/lib/supabase/middleware.ts:20` |
| 頁面 | `src/app/settings/` **不存在** | — |
| 非 workspace 頁面頂部列 | `AppTopBar` | `src/components/shared/app-top-bar.tsx` |

## 3. 資料模型

**不需要 migration。** 所有欄位與權限都已存在。

| 欄位 | 寫入方式 | 驗證 |
| --- | --- | --- |
| `profiles.full_name` | Server Action `updateProfile` | trim 後 1～80 字（與 `signupSchema.fullName` 一致） |
| `profiles.avatar_url` | 瀏覽器上傳到 `avatars/{user_id}/` 後，Server Action 寫入 URL | 必須是本專案 `avatars` bucket 的 public URL，且路徑第一層等於自己的 user id |
| `profiles.locale` | 既有 `setLocale` | 既有 `isLocale` |
| `profiles.theme` | 新 Server Action `setTheme` | `'light' \| 'dark' \| 'system'` |
| `auth.users.email` | `supabase.auth.updateUser({ email })` | Email 格式；確認後由 trigger 同步 `profiles.email` |
| `auth.users` 密碼 | `supabase.auth.updateUser({ password })` | 8～72 字元 |

## 4. API 設計

所有 Server Action 放在 `src/app/settings/actions.ts`（新檔），回傳 `ActionResult`。

### 4.1 Validation（`src/lib/validations/account.ts`，新檔）

```ts
export const profileSchema = z.object({
  fullName: z.string().trim().min(1, "validation.nameRequired").max(80, "validation.nameTooLong"),
});

export const changeEmailSchema = z.object({ email }); // 沿用 auth.ts 的 email 規則

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "validation.passwordRequired"),
    password: newPassword,            // 沿用 auth.ts：8～72
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, { message: "validation.passwordMismatch", path: ["confirmPassword"] })
  .refine((v) => v.password !== v.currentPassword, { message: "validation.passwordSameAsCurrent", path: ["password"] });
```

`email`、`newPassword` 需從 `src/lib/validations/auth.ts` export 出來共用。

### 4.2 Server Actions

| Action | 輸入 | 處理 | 回傳 / 錯誤 |
| --- | --- | --- | --- |
| `updateProfile(input)` | `{ fullName }` | `requireUser` 等效檢查（未登入 → `errors.authRequired`；停用 → `errors.accountDisabled`）→ `profiles.update({ full_name }).eq("id", uid).select("id")` | `ok()`；0 列 → `errors.permissionDenied` |
| `setAvatar(url \| null)` | 上傳後的 public URL，或 `null`（移除） | 驗證 URL 前綴為 `${SUPABASE_URL}/storage/v1/object/public/avatars/${uid}/`；更新 `avatar_url` | `ok({ previousUrl })`；格式不符 → `errors.invalidInput` |
| `setTheme(theme)` | `'light'\|'dark'\|'system'` | 更新 `profiles.theme` | `ok()` |
| `changeEmail(input)` | `{ email }` | 與目前 email 相同 → `errors.emailUnchanged`；`supabase.auth.updateUser({ email }, { emailRedirectTo: callbackUrl(getSiteUrl(), "/settings/security") })` | `ok()`；Auth 錯誤走 `mapAuthError` |
| `changePassword(input)` | `{ currentPassword, password, confirmPassword }` | 見 §4.3 | `ok()`；目前密碼錯 → `errors.currentPasswordWrong` |

**頭貼流程**：上傳在瀏覽器端用既有 `uploadPublicImage("avatars", userId, file)`；寫入成功後才呼叫 `removePublicImage("avatars", previousUrl)` 刪舊檔（與 workspace logo 的做法一致，見 `general-settings-form.tsx:87-98`）。寫入失敗時刪掉剛上傳的新檔，避免孤兒檔案。

**`emailRedirectTo` 與信件範本**（已讀程式碼確認）：

- `supabase/templates/email_change.html:3` 註解寫明此範本用於「個人設定頁修改 Email」，連結為 `{{ .SiteURL }}/auth/confirm?token_hash=...&type=email_change&next={{ .RedirectTo | urlquery }}`（`:13`）。
- 現有註冊流程的 `emailRedirectTo` 是 `callbackUrl(siteUrl, next)` = `${siteUrl}/auth/callback?next=...`（`src/app/(auth)/actions.ts:31-33`、`:66`）。
- `/auth/confirm` 以 `resolveNextPath` 處理 `next`：同源路徑都接受，指向 `/auth/callback` 時會再解開一層取出內層 `next`（`src/lib/redirect.ts`）。因此沿用 `callbackUrl(..., "/settings/security")` 即可導回設定頁。
- `callbackUrl` 目前是 `(auth)/actions.ts` 內的私有函式，需搬到共用位置（例如 `src/lib/redirect.ts`）再 import。
- 雲端 Supabase 的 Redirect URLs 允許清單需包含正式網址（`docs/DEPLOYMENT.md` §2 已要求 `/**`）。

### 4.3 變更密碼：目前密碼的驗證方式

Supabase `updateUser({ password })` 本身不驗證目前密碼。`@supabase/auth-js` 2.120.0 的 `UserAttributes.current_password` 註解寫明：只有伺服器設定 `GOTRUE_SECURITY_UPDATE_PASSWORD_REQUIRE_CURRENT_PASSWORD = true` 時才會檢查（`node_modules/@supabase/auth-js/dist/module/lib/types.d.ts:428-435`）。Supabase 雲端 Dashboard 是否提供此開關，**目前無法驗證**。

| 方案 | 做法 | 取捨 |
| --- | --- | --- |
| A（建議） | Server Action 先以 `signInWithPassword({ email, password: currentPassword })` 驗證，成功後再 `updateUser({ password })` | 不依賴雲端設定；副作用是會換發新的 session cookie（同一使用者，可接受） |
| B | 傳 `current_password` 給 `updateUser` | 需確認雲端已開啟對應設定，否則等於沒有驗證 |

另外，若雲端開啟了「Secure password change」，`updateUser({ password })` 可能要求 `nonce`（需先 `reauthenticate()`）。此設定狀態**無法從 repo 驗證**【待驗證 V2】；若開啟，流程需加上「寄送驗證碼 → 輸入驗證碼」一步。

**Google 登入使用者**：`user.identities` 沒有 `provider = 'email'` 時，不顯示「變更密碼」區塊，改顯示說明文字。

### 4.4 主題同步

| 時機 | 行為 |
| --- | --- |
| 使用者在設定頁或使用者選單切換主題 | `next-themes` 立即切換 + 呼叫 `setTheme` 寫入 profile（失敗只記錄，不打斷 UI，與 `setLocale` 一致） |
| 登入後首次載入 | 【待決定 A-D2】是否以 `profiles.theme` 覆蓋瀏覽器端設定 |

## 5. 頁面與流程

### 5.1 路由與檔案

| 路徑 | 檔案 | 說明 |
| --- | --- | --- |
| `/settings` | `src/app/settings/layout.tsx` | `requireUser("/settings")`；上方 `AppTopBar`；左上「返回 workspace」連結（`profile.last_workspace_id` 對應的 slug，查不到則連到 `/onboarding`） |
| `/settings` | `src/app/settings/page.tsx` | 個人資料 + 偏好 |
| `/settings/security` | `src/app/settings/security/page.tsx` | Email、密碼 |
| — | `src/app/settings/actions.ts` | Server Actions |

使用者選單（`src/components/shared/user-menu.tsx`）在主題 / 語言之前加一項「帳號設定」→ `/settings`。

> 命名注意：workspace 設定在 `/w/{slug}/settings`，個人設定在 `/settings`。i18n 文字用「帳號設定」與「Workspace 設定」區分。

### 5.2 變更 Email 流程

```mermaid
sequenceDiagram
    actor U as 使用者
    participant P as /settings/security
    participant SA as changeEmail (Server Action)
    participant A as Supabase Auth
    participant M as 新舊信箱
    participant C as /auth/confirm
    participant DB as profiles

    U->>P: 輸入新 Email
    P->>SA: changeEmail({ email })
    SA->>A: updateUser({ email }, { emailRedirectTo })
    A-->>SA: ok（email 尚未變更）
    SA-->>P: ok
    P-->>U: 提示：請到信箱確認
    A->>M: 寄出確認信（double_confirm_changes = true 時新舊信箱都會收到）
    U->>C: 點擊連結（token_hash, type=email_change）
    C->>A: verifyOtp
    A->>DB: trigger handle_user_email_change 同步 profiles.email
    C-->>U: 導回 /settings/security
```

### 5.3 變更密碼流程

```mermaid
flowchart TD
    A[輸入目前密碼、新密碼、確認新密碼] --> B{前端 zod 驗證}
    B -->|失敗| A
    B -->|通過| C[changePassword Server Action]
    C --> D{是否為 Email 登入帳號}
    D -->|否| E[回傳 errors.passwordNotSet]
    D -->|是| F[signInWithPassword 驗證目前密碼]
    F -->|失敗| G[回傳 errors.currentPasswordWrong]
    F -->|成功| H["updateUser({ password })"]
    H -->|失敗| I[mapAuthError]
    H -->|成功| J[toast 成功，清空表單]
```

## 6. 錯誤代碼與 i18n

新增 i18n key（zh-TW / en 同步）：

| key | zh-TW |
| --- | --- |
| `account.title` | 帳號設定 |
| `account.tabs.profile` / `account.tabs.security` | 個人資料 / 帳號安全 |
| `account.backToWorkspace` | 返回 Workspace |
| `account.name` / `account.avatar` / `account.removeAvatar` | 顯示名稱 / 頭貼 / 移除頭貼 |
| `account.preferences` / `account.theme` / `account.language` | 偏好設定 / 主題 / 語言 |
| `account.emailTitle` / `account.emailSent` | 變更 Email / 確認信已寄出，請到信箱完成確認 |
| `account.passwordTitle` / `account.passwordChanged` | 變更密碼 / 密碼已更新 |
| `account.passwordGoogleOnly` | 你使用 Google 登入，沒有設定密碼 |
| `errors.currentPasswordWrong` | 目前密碼不正確 |
| `errors.emailUnchanged` | 新 Email 與目前相同 |
| `errors.passwordNotSet` | 此帳號沒有設定密碼 |
| `validation.passwordSameAsCurrent` | 新密碼不能與目前密碼相同 |

`common.account` 已存在（使用者選單的 aria-label），可沿用。

## 7. 驗收標準

| # | 條件 | 驗證方式 |
| --- | --- | --- |
| A1 | 未登入開 `/settings` 會導向 `/login?next=/settings`，登入後回到 `/settings` | 手動 |
| A2 | 修改名稱後，workspace 成員列表、指派選單、留言作者都顯示新名稱（重新整理後） | 手動 |
| A3 | 名稱空白或超過 80 字被拒絕，前後端訊息一致 | 手動 + 直接呼叫 action |
| A4 | 上傳 png/jpeg/webp/gif ≤ 2MB 成功；其他格式或過大顯示錯誤 | 手動 |
| A5 | 換頭貼後，舊檔從 `avatars` bucket 刪除；Google 頭貼 URL 不會被嘗試刪除 | Supabase Storage 檢查 |
| A6 | `setAvatar` 傳入其他使用者資料夾或外部網址 → `errors.invalidInput` | 直接呼叫 action |
| A7 | 切換語系 / 主題後，在另一個瀏覽器登入同帳號看到相同設定（主題依 A-D2 決定） | 兩個瀏覽器 |
| A8 | 變更 Email：送出後 `profiles.email` 尚未變更；完成確認後才變更 | 本機 Inbucket（`supabase start`）+ SQL |
| A9 | 變更密碼：目前密碼錯誤被拒；成功後可用新密碼登入，舊密碼無法登入 | 手動 |
| A10 | Google 登入帳號看不到變更密碼表單 | 手動 |
| A11 | 被停用的帳號呼叫任一 action → `errors.accountDisabled` | SQL 設 `is_disabled = true` 後呼叫 |
| A12 | 使用者選單有「帳號設定」入口；workspace 內與 onboarding 頁都可進入 | 手動 |
| A13 | `typecheck`、`lint`、`build` 通過；中英文無缺 key | CI / 本機 |

## 8. 【待決定】與【待驗證】清單

| # | 問題 | 選項 / 驗證方式 | 建議 |
| --- | --- | --- | --- |
| A-D1 | 驗證目前密碼的方式 | §4.3 A / B | A |
| A-D2 | 登入時是否以 `profiles.theme` 覆蓋瀏覽器主題 | a. 覆蓋 b. 只在設定頁顯示，瀏覽器端優先 | a，與語系行為一致 |
| A-D3 | 頁面路徑 | `/settings`（middleware 已保護）或 `/account` | `/settings` |
| A-D4 | 設定頁是否要在 workspace 外框（側邊欄）內顯示 | a. 獨立頁面 + `AppTopBar` b. 放在 `/w/{slug}/account` | a，個人設定不屬於任何 workspace |
| A-D5 | 刪除帳號 | 不在本規格。已知限制：`workspaces.owner_id` 為 `on delete restrict`（`init_schema.sql:116`），擁有 workspace 的使用者必須先轉移或刪除 workspace，且付費 workspace 受 `workspaces_before_delete` 限制 | 另立規格 |
| V1 | 確認信點擊後是否能回到 `/settings/security` | 已讀程式碼確認可行（§4.2）；仍需在本機 Inbucket 實際點一次 | 實作時驗收 A8 一併確認 |
| V2 | 雲端 Supabase 的 Secure password change / Secure email change 設定狀態 | Supabase Dashboard → Auth 設定 | 實作前確認 |

## 9. Review 檢查重點

- [ ] 所有 Server Action 都先檢查登入與 `is_disabled`。
- [ ] `setAvatar` 驗證 URL 屬於自己的 `avatars/{uid}/` 路徑（避免把別人的檔案或外部追蹤網址設成頭貼）。
- [ ] 寫入 `profiles` 有 `.select()` 並檢查影響列數。
- [ ] 沒有使用 service role。
- [ ] 變更密碼不會在 log 中輸出密碼。
- [ ] Email 變更成功訊息不宣稱「已變更」，只說「已寄出確認信」。
- [ ] `email` / `newPassword` 規則與註冊、重設密碼共用同一份 zod 定義。
