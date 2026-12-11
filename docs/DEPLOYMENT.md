# 部署到雲端 Supabase + Vercel

本機 `supabase start` 會讀 `supabase/config.toml`，自動套用信件範本、回跳網址、Google 登入等設定。
**雲端 Supabase 不會讀這個檔案**，以下設定都要到 Dashboard 手動完成。

## 1. 套用資料庫 migration

```bash
npx supabase login
npx supabase link --project-ref <你的 project ref>
npx supabase db push
```

`supabase/migrations/` 會依檔名順序執行。`20261211000005_security_hardening.sql` 是安全強化，必須套用。

## 2. Auth → URL Configuration

| 欄位 | 值 |
| --- | --- |
| Site URL | 正式網址，例如 `https://teamflow.vercel.app` |
| Redirect URLs | `https://teamflow.vercel.app/**`<br>Vercel Preview 網址也要測的話，再加 `https://*-<你的帳號>.vercel.app/**` |

沒有加入 Redirect URLs 的網址，Supabase 會改導回 Site URL，登入後就回不到原本的頁面（例如邀請頁）。

## 3. Auth → Email Templates（重要）

預設範本使用 PKCE 流程：驗證連結只能在「發起註冊的同一個瀏覽器」打開。
使用者在電腦上註冊、改用手機收信點連結，就會驗證失敗。

TeamFlow 改用 `token_hash` 流程（`/auth/confirm`），跨裝置也能驗證。
請把 repo 中的範本內容貼到對應欄位：

| Dashboard 範本 | 貼上的檔案 | 建議主旨 |
| --- | --- | --- |
| Confirm signup | `supabase/templates/confirmation.html` | 確認你的 TeamFlow 帳號 · Confirm your TeamFlow account |
| Reset Password | `supabase/templates/recovery.html` | 重設 TeamFlow 密碼 · Reset your TeamFlow password |
| Change Email Address | `supabase/templates/email_change.html` | 確認新的 Email · Confirm your new email |

範本中的連結格式是
`{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=...&next={{ .RedirectTo | urlquery }}`。

## 4. Auth → Providers

- **Email**：開啟「Confirm email」；最短密碼長度設為 8（與前端驗證一致）。
- **Google**：填入 Google Cloud Console 的 Client ID / Secret。
  Google 端的「已授權的重新導向 URI」填 `https://<project-ref>.supabase.co/auth/v1/callback`。

## 5. Vercel 環境變數

依 `.env.example` 在 Vercel → Project Settings → Environment Variables 填入：

- `NEXT_PUBLIC_SITE_URL`、`NEXT_PUBLIC_SUPABASE_URL`、`NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`（只放伺服器端，不可加 `NEXT_PUBLIC_`）
- `CRON_SECRET`：16 字元以上隨機字串。Vercel Cron 會自動帶上，用來保護 `/api/cron/*`
- Stripe 相關變數（第 7 步）

## 6. 排程（Vercel Cron）

`vercel.json` 設定每天 UTC 19:00（台灣時間 03:00）呼叫 `/api/cron/storage-cleanup`：
找出資料列已刪除、但 Storage 上還留著的附件檔案並刪除。
附件、任務、專案被刪除後，儲存用量會在下一次排程執行後下降。

## 7. 邀請成員

建立邀請時，系統只產生邀請連結，**不會寄信**。邀請人需自行把連結傳給對方（Slack、Email 等）。
如需自動寄送邀請信，要另外串接寄信服務（例如 Resend），屬於額外功能。
