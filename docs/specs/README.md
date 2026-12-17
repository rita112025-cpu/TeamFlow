# TeamFlow 待實作功能規格（總覽）

> 本資料夾是**實作前的設計文件**，不是已完成功能的說明。
> 協作方式：Rita 依規格撰寫程式碼，Claude 只做 review。
> 每份規格中的「現況」只寫 repo 內實際讀到的內容（附檔案與行號）；「設計」是提案，標記 **【待決定】** 的項目需要 Rita 先決定再動工。

## 1. 文件清單

| 檔案 | 功能 | 新增 migration | 外部服務 |
| --- | --- | :-: | --- |
| [01-global-search.md](./01-global-search.md) | 全域搜尋 ⌘K | 1 支（可選） | 無 |
| [02-account-settings.md](./02-account-settings.md) | 個人帳號設定 `/settings` | 無 | 無（Email 變更走 Supabase Auth） |
| [03-billing.md](./03-billing.md) | Billing / Stripe 訂閱 | 1 支 | Stripe |
| [04-platform-admin.md](./04-platform-admin.md) | 平台 Admin 後台 `/admin` | 1 支 | Supabase Auth Admin API |

## 2. 關於「step 5」的編號

repo 內沒有 roadmap 文件，但 commit 與註解中有以下編號紀錄：

| 來源 | 內容 |
| --- | --- |
| commit `9752708` 訊息本文 | `Step 5 — projects and tasks` |
| `supabase/migrations/20261211000005_security_hardening.sql:4` | 「第 1～4 步安全審查的修正」 |
| `src/hooks/queries/use-subscription.ts:3` | 「第 4 步用於…；第 7 步 Billing 頁沿用」 |
| `src/app/w/[slug]/settings/layout.tsx:3` | 「第 7 步會加入『帳單』分頁」 |

依上述紀錄，原計畫的 Step 5 是「專案與任務」，已合併到 `main`；Billing 原本排在第 7 步。
第 6 步與第 8 步以後的內容，repo 內沒有紀錄，**無法驗證**。本資料夾的四份規格不沿用舊編號，改用 01～04 檔名。

## 3. 建議實作順序

```mermaid
flowchart LR
    A["01 全域搜尋<br/>後端 RPC 已存在<br/>主要是前端"] --> B["02 個人帳號設定<br/>無新資料表<br/>欄位權限已開放"]
    B --> C["03 Billing<br/>新 migration + Stripe<br/>涉及金流"]
    C --> D["04 Admin 後台<br/>service role<br/>權限最高"]
```

| 順序 | 功能 | 理由（依 repo 現況） | 主要風險 |
| :-: | --- | --- | --- |
| 1 | 全域搜尋 | `search_workspace` RPC 已存在且已被 `useTaskSearch` 使用（`src/hooks/queries/use-docs.ts:215`）；`cmdk` 已在 `package.json`；首頁已宣傳「⌘K 一鍵搜尋」（`messages/zh-TW.json` `landing.feature.searchDesc`），但目前沒有實作 | 中文內文搜尋有限制（見 01 §2.3） |
| 2 | 個人帳號設定 | `profiles` 的 `full_name, avatar_url, locale, theme` 已開放使用者更新（`20261129000003_rls_policies.sql:43`）；`avatars` bucket 與政策已建立；`/settings` 已列入 middleware 保護路徑（`src/lib/supabase/middleware.ts:20`） | Email 變更流程需實測信件範本 |
| 3 | Billing | 資料表、環境變數、`stripe` 套件、權限常數都已就緒，缺 Checkout / Webhook / 頁面 | 金流與 Webhook 正確性；需要 Stripe 測試帳號 |
| 4 | Admin 後台 | 需使用 service role 繞過 RLS；停用使用者會影響其擁有的 workspace 與訂閱，放在 Billing 之後可一起處理 | 權限繞過、誤停用 |

**取捨**：若優先目標是開始收費，可把 03 Billing 提到第一個；01、02 與 03 之間沒有程式相依，順序可以調換。04 依賴 03 的訂閱顯示（Admin 要看各 workspace 方案），建議維持在 03 之後。這個順序由 Rita 決定。

## 4. 共通約定（沿用現有程式碼）

以下都是 repo 現有寫法，新功能沿用即可：

| 項目 | 現有做法 | 位置 |
| --- | --- | --- |
| Server Action 回傳 | `ActionResult<T>`，失敗時 `error` 為 i18n key | `src/lib/action-result.ts` |
| DB 錯誤格式 | trigger / RPC 拋出 `分類:代碼`，前端以 `DB_ERROR_MAP` 對照 i18n | `src/lib/action-result.ts` `DB_ERROR_MAP` |
| Client 端寫入 | 寫入一律 `.select()`，用 `assertAffected` 檢查（RLS 擋下 UPDATE/DELETE 不會回錯） | `src/lib/app-error.ts` |
| Query key | 集中在 `queryKeys` | `src/lib/query-keys.ts` |
| 權限（前端顯示用） | `can(role, action)`；真正權限由 RLS 強制 | `src/lib/permissions.ts` |
| Service role | `createAdminClient()`，`server-only` | `src/lib/supabase/admin.ts` |
| 伺服器端環境變數 | lazy 驗證（`getStripeEnv()`、`getServiceRoleKey()`） | `src/lib/env.ts` |
| Migration | 不修改已發布的 migration，新增檔案往後接（見 000005 檔頭說明） | `supabase/migrations/` |
| i18n | `messages/zh-TW.json` 與 `messages/en.json` 同步新增 | `messages/` |
| Route Handler 驗證 | 常數時間比對密鑰 | `src/app/api/cron/storage-cleanup/route.ts` |

## 5. 每份規格的結構

1. 目標與範圍（含不做的事）
2. 現況盤點（只列實際讀到的內容）
3. 資料模型（新增 / 變更的資料表、函式、RLS）
4. API 設計（Server Action、Route Handler、RPC、Client 查詢）
5. 頁面與流程（Mermaid）
6. 錯誤代碼與 i18n
7. 驗收標準（可逐條勾選）
8. 【待決定】清單
9. Review 檢查重點（Claude review 時逐項確認）

## 6. 驗證狀態

- 本資料夾內容是**文件**，沒有修改任何程式碼或 migration。
- 規格中的 SQL 與 TypeScript 片段是設計示意，**尚未實際執行或編譯**。
- 有實際驗證過的項目，會在該份規格中寫明驗證方式。
