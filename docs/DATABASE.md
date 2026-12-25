# TeamFlow 資料庫設計（Supabase / Postgres）

> 本文件是 TeamFlow 的資料庫設計說明。實際 SQL 位於 `supabase/migrations/`，
> 依檔名順序執行：
>
> | 檔案 | 內容 |
> | --- | --- |
> | `20261129000001_init_schema.sql` | Extensions、Enum、所有資料表、索引 |
> | `20261129000002_functions_triggers.sql` | 權限 helper、自動化 Trigger（活動紀錄、通知、方案限制）、RPC |
> | `20261129000003_rls_policies.sql` | 所有資料表的 Row Level Security |
> | `20261129000004_storage_realtime.sql` | Storage buckets 與政策、Realtime publication |
> | `20261211000005_security_hardening.sql` | 安全強化：欄位層級寫入權限、付費中不可刪 workspace、儲存額度以實際檔案計算、上限檢查加鎖 |
> | `20261212000006_review_fixes.sql` | 第二次審查修正：上傳額度函式權限、非 Admin 只能改自己任務的 parent_id、封存專案在資料庫層唯讀 |
> | `20261212000007_block_delete_foreign_subtasks.sql` | Member 不能刪除底下有別人建立子任務的父任務（需 Admin 處理） |
> | `20261212000008_realtime_authorization.sql` | Presence 使用 private channel，只有 workspace 成員能加入（realtime.messages RLS） |
> | `20261212000009_docs_hardening.sql` | 文件內容 / 圖示長度上限、禁止巢狀頁面循環 |
> | `20261218000011_billing.sql` | Stripe Webhook 唯一寫入入口 `apply_stripe_event`（事件去重、同步訂閱與方案、付款失敗通知，單一交易）、帳單頁用量 `workspace_usage`、無法對應 workspace 的事件清單 `stripe_unmatched_events` |

---

## 1. 設計原則

1. **Workspace 是租戶邊界**：所有業務資料都帶 `workspace_id`（即使能從 project 推得），
   讓 RLS 只需一次 `is_workspace_member(workspace_id)` 判斷，查詢快、政策簡單。
2. **權限在資料庫層強制**：前端隱藏按鈕只是 UX，真正的權限由 RLS 擋。
   Viewer 即使直接打 API 也寫不進任何東西。
3. **副作用交給 Trigger**：活動紀錄、通知、方案上限檢查都在 DB 做，
   不論資料是從前端、Server Action 或 Webhook 寫入，行為都一致，不會漏。
4. **計費相關欄位只有 service role 能寫**：`subscriptions`、`workspaces.plan`
   只由 Stripe Webhook（伺服器端 service role key）更新，使用者無法自己升級。
5. **排序用浮點 `position`**：Kanban 拖拉時只需更新被拖的那一筆
   （取前後兩筆的中間值），不用整欄重排。

---

## 2. ERD

```mermaid
erDiagram
    auth_users ||--|| profiles : "1:1 (trigger 自動建立)"

    profiles ||--o{ workspaces : "owner"
    profiles ||--o{ workspace_members : "加入"
    workspaces ||--o{ workspace_members : "成員"
    workspaces ||--o{ workspace_invitations : "邀請"
    workspaces ||--|| subscriptions : "訂閱 (1:1)"
    plan_limits ||--o{ workspaces : "方案上限"

    workspaces ||--o{ projects : "擁有"
    projects ||--o{ task_statuses : "看板欄位"
    projects ||--o{ tasks : "包含"
    task_statuses ||--o{ tasks : "目前狀態"
    tasks ||--o{ tasks : "子任務 parent_id"
    profiles ||--o{ tasks : "assignee"

    workspaces ||--o{ labels : "標籤"
    tasks ||--o{ task_labels : ""
    labels ||--o{ task_labels : ""

    tasks ||--o{ comments : "留言"
    profiles ||--o{ comments : "author"
    tasks ||--o{ attachments : "附件"

    workspaces ||--o{ docs : "文件"
    docs ||--o{ docs : "子頁面 parent_id"
    projects |o--o{ docs : "可選歸屬"
    docs ||--o{ doc_task_links : ""
    tasks ||--o{ doc_task_links : ""

    workspaces ||--o{ activities : "活動紀錄"
    profiles ||--o{ notifications : "收件人"
    stripe_events {
        text id PK "Stripe event id (冪等)"
    }

    profiles {
        uuid id PK "= auth.users.id"
        text email
        text full_name
        text avatar_url
        text locale "zh-TW | en"
        text theme "light | dark | system"
        bool is_platform_admin "Admin 後台權限"
        bool is_disabled "被停用"
        uuid last_workspace_id FK
        timestamptz created_at
        timestamptz updated_at
    }

    workspaces {
        uuid id PK
        text name
        text slug UK "URL 用"
        text logo_url
        uuid owner_id FK
        plan_tier plan "free | pro | team"
        int task_seq "任務編號計數器"
        timestamptz created_at
        timestamptz updated_at
    }

    workspace_members {
        uuid workspace_id PK,FK
        uuid user_id PK,FK
        workspace_role role "owner | admin | member | viewer"
        timestamptz joined_at
    }

    workspace_invitations {
        uuid id PK
        uuid workspace_id FK
        text email "NULL = 任何人可用的連結"
        workspace_role role
        text token UK
        uuid invited_by FK
        timestamptz expires_at
        timestamptz accepted_at
        uuid accepted_by FK
        timestamptz revoked_at
    }

    subscriptions {
        uuid id PK
        uuid workspace_id UK,FK
        text stripe_customer_id UK
        text stripe_subscription_id UK
        text stripe_price_id
        plan_tier plan
        billing_interval interval "month | year"
        subscription_status status
        timestamptz current_period_end
        bool cancel_at_period_end
        timestamptz canceled_at
    }

    plan_limits {
        plan_tier plan PK
        int max_projects "NULL = 無限"
        int max_members "NULL = 無限"
        int max_storage_mb
    }

    projects {
        uuid id PK
        uuid workspace_id FK
        text name
        text description
        text color
        text icon
        text key "任務前綴，如 TF"
        project_status status "active | archived"
        float position
        uuid created_by FK
    }

    task_statuses {
        uuid id PK
        uuid project_id FK
        uuid workspace_id FK
        text name
        text color
        status_category category "backlog | todo | in_progress | done | canceled"
        float position
    }

    tasks {
        uuid id PK
        uuid workspace_id FK
        uuid project_id FK
        uuid status_id FK
        uuid parent_id FK "子任務"
        int number "workspace 內流水號"
        text title
        text description "Markdown"
        task_priority priority "none | low | medium | high | urgent"
        uuid assignee_id FK
        date start_date "Timeline 用"
        date due_date
        float position
        timestamptz completed_at
        uuid created_by FK
        tsvector search_vector "全文搜尋"
    }

    labels {
        uuid id PK
        uuid workspace_id FK
        text name
        text color
    }

    task_labels {
        uuid task_id PK,FK
        uuid label_id PK,FK
    }

    comments {
        uuid id PK
        uuid workspace_id FK
        uuid task_id FK
        uuid author_id FK
        text body "Markdown"
        uuid_array mentioned_user_ids "@提及"
        timestamptz edited_at
    }

    attachments {
        uuid id PK
        uuid workspace_id FK
        uuid task_id FK
        uuid uploaded_by FK
        text storage_path "attachments bucket 路徑"
        text file_name
        text mime_type
        bigint size_bytes
    }

    docs {
        uuid id PK
        uuid workspace_id FK
        uuid project_id FK "可為 NULL"
        uuid parent_id FK
        text title
        text icon
        text content "Markdown"
        float position
        bool is_archived
        uuid created_by FK
        uuid updated_by FK
        tsvector search_vector
    }

    doc_task_links {
        uuid doc_id PK,FK
        uuid task_id PK,FK
        uuid created_by FK
    }

    activities {
        bigint id PK
        uuid workspace_id FK
        uuid project_id FK
        uuid task_id FK
        uuid doc_id FK
        uuid actor_id FK
        text action "task.created / task.status_changed ..."
        jsonb metadata "前後值"
        timestamptz created_at
    }

    notifications {
        uuid id PK
        uuid user_id FK "收件人"
        uuid workspace_id FK
        uuid actor_id FK
        notification_type type "mention | assigned | comment | invite_accepted | ..."
        uuid task_id FK
        uuid doc_id FK
        uuid comment_id FK
        jsonb payload
        timestamptz read_at
    }
```

---

## 3. 資料表說明

### 3.1 身分與團隊

| 資料表 | 用途 | 重點 |
| --- | --- | --- |
| `profiles` | 使用者公開資料 | 使用者註冊時由 `handle_new_user` trigger 自動建立；`is_platform_admin`、`is_disabled` 一般使用者無法修改（欄位層級權限） |
| `workspaces` | 團隊 / 租戶 | 建立後 trigger 自動把建立者加為 `owner`、建立 free 訂閱列；`plan` 只有 service role 能改 |
| `workspace_members` | 成員與角色 | 複合主鍵 `(workspace_id, user_id)`；每個 workspace 恰好一位 owner |
| `workspace_invitations` | 邀請連結 | `email` 有值 = 指定信箱邀請；`NULL` = 任何拿到連結的人都能加入。接受邀請走 `accept_invitation(token)` RPC |

### 3.2 計費

| 資料表 | 用途 | 重點 |
| --- | --- | --- |
| `plan_limits` | 各方案上限 | 改上限只要改資料，不用改程式。預設 Free 3 專案 / 5 成員，Pro 無限專案 / 20 成員，Team 無限 |
| `subscriptions` | 與 Stripe 同步的訂閱狀態 | 一個 workspace 一列；Webhook 收到 `customer.subscription.*`、`invoice.payment_failed` 時更新 |
| `stripe_events` | Webhook 冪等紀錄 | Stripe 可能重送事件，先 insert event id，重複就跳過 |

> **降級策略**：降回 Free 後若已有 > 3 個專案，舊專案保留可用，但無法再新增，
> 直到數量低於上限。成員同理（不會自動踢人）。

### 3.3 專案與任務

| 資料表 | 用途 | 重點 |
| --- | --- | --- |
| `projects` | 專案 | 新增時 trigger 檢查方案上限，並建立預設 5 個看板欄位 |
| `task_statuses` | 看板欄位（每個專案自訂） | `category` 讓不同專案的自訂欄位仍能統一判斷「完成」 |
| `tasks` | 任務 | `parent_id` 做子任務（限一層）；`number` 由 workspace 計數器產生，顯示成 `TF-42`；`search_vector` 是 generated column |
| `labels` / `task_labels` | 標籤（多對多） | 標籤屬於 workspace，跨專案共用 |
| `comments` | 留言 | 前端解析 `@` 後把 user id 放進 `mentioned_user_ids`，trigger 只會通知同 workspace 的成員 |
| `attachments` | 附件 metadata | 實體檔案在 Storage `attachments` bucket，路徑 `{workspace_id}/{task_id}/{uuid}-{檔名}` |

**四種視圖的資料同步**：List / Board / Calendar / Timeline 都讀同一張 `tasks` 表，
只是用不同欄位呈現（Board 用 `status_id + position`、Calendar 用 `due_date`、
Timeline 用 `start_date ~ due_date`），前端共用同一份 TanStack Query 快取，
所以在任一視圖修改，其他視圖自然同步。

### 3.4 文件

| 資料表 | 用途 | 重點 |
| --- | --- | --- |
| `docs` | Notion 式文件 | `parent_id` 支援巢狀頁面；`project_id` 可選，讓文件歸在專案底下 |
| `doc_task_links` | 文件 ↔ 任務雙向連結 | 在文件中用 `/task` 指令插入任務時寫入；任務詳情頁可反查連結的文件 |

### 3.5 活動與通知

| 資料表 | 用途 | 重點 |
| --- | --- | --- |
| `activities` | 全站 Activity Feed + 任務活動紀錄 | 全部由 trigger 寫入，使用者無法偽造；`metadata` 存前後值，例如 `{"from":"Todo","to":"Done"}` |
| `notifications` | 通知中心 | 由 trigger 產生：被指派、被 @、自己的任務有新留言、邀請被接受；啟用 Realtime，前端即時跳出 |

`activities.action` 值一覽：

| action | 觸發時機 |
| --- | --- |
| `project.created` / `project.archived` / `project.restored` / `project.deleted` | 建立 / 封存 / 取消封存 / 刪除專案 |
| `task.created` / `task.deleted` | 建立 / 刪除任務 |
| `task.title_changed` | 改標題 |
| `task.status_changed` | 移動看板欄位 |
| `task.assigned` / `task.unassigned` | 指派人變更 |
| `task.priority_changed` | 優先級變更 |
| `task.due_date_changed` | 截止日變更 |
| `task.completed` | 進入 `done` 類別的欄位 |
| `comment.created` | 新留言 |
| `attachment.added` | 上傳附件 |
| `doc.created` | 建立文件 |
| `member.joined` / `member.role_changed` / `member.removed` | 成員異動 |

---

## 4. 角色權限矩陣（由 RLS 強制）

| 動作 | Owner | Admin | Member | Viewer |
| --- | :-: | :-: | :-: | :-: |
| 檢視專案 / 任務 / 文件 / 活動 | ✅ | ✅ | ✅ | ✅ |
| 建立 / 編輯任務、子任務、標籤指派 | ✅ | ✅ | ✅ | ❌ |
| 刪除任務 | ✅ | ✅ | 僅自己建立的 | ❌ |
| 留言 / 上傳附件 | ✅ | ✅ | ✅ | ❌ |
| 編輯 / 刪除留言 | 刪除任何人的 | 刪除任何人的 | 僅自己的 | ❌ |
| 建立 / 編輯文件 | ✅ | ✅ | ✅ | ❌ |
| 建立 / 封存 / 刪除專案、管理看板欄位 | ✅ | ✅ | ❌ | ❌ |
| 管理標籤 | ✅ | ✅ | ❌ | ❌ |
| 邀請成員 / 修改角色 / 移除成員 | ✅ | ✅（不能動 Owner、不能升人為 Owner） | ❌ | ❌ |
| 修改 Workspace 名稱、Logo | ✅ | ✅ | ❌ | ❌ |
| 查看 Billing | ✅ | ✅ | ❌ | ❌ |
| 升級 / 降級 / 取消訂閱 | ✅ | ❌ | ❌ | ❌ |
| 刪除 Workspace、轉移 Owner | ✅ | ❌ | ❌ | ❌ |

**平台管理員（Admin 後台）**：`profiles.is_platform_admin = true` 的使用者。
後台頁面在伺服器端先驗證此旗標，再用 service role 讀取所有資料；
停用使用者時同時設 `profiles.is_disabled = true` 並呼叫 Supabase Admin API ban 該帳號。
被停用的使用者所有 RLS helper 都回傳 false，即使 token 還沒過期也讀不到資料。

---

## 5. 即時協作

| 機制 | 用途 |
| --- | --- |
| Postgres Changes（`supabase_realtime` publication） | `tasks`、`task_statuses`、`task_labels`、`comments`、`attachments`、`projects`、`docs`、`doc_task_links`、`activities`、`notifications`、`workspace_members` 的變更即時推送；INSERT / UPDATE 套用 RLS，看不到的資料不會收到 |
| Presence（`workspace:{id}` private channel） | 誰在線上、誰正在看哪個專案 / 任務；不需資料表。能否加入由 `realtime.messages` 的 RLS 決定（migration 000008），presence 只傳 user_id 與位置，名稱與頭貼由成員清單查出（避免偽造） |
| `replica identity full` | 開在 `tasks` / `comments` 等表，讓 UPDATE 事件的 old record 帶較完整欄位 |

**DELETE 事件的限制（設計前提）**：依 Supabase 官方文件，啟用 RLS 的資料表，DELETE 事件的
old record **只有主鍵**，而且 DELETE 事件**不套用 RLS 過濾**。因此：

- 前端處理 DELETE 時只用 `id` 從所有相關快取中移除，不讀取舊資料的其他欄位
  （例如無法得知被刪任務原本在哪一欄 → 直接在整份任務快取中依 id 過濾）。
- 主鍵是無意義的 UUID / 流水號，就算其他 workspace 的訂閱者收到也不會洩漏內容；
  訂閱時仍以 `workspace_id=eq.{id}` filter 縮小範圍。
- `task_labels` 這類複合主鍵的表，DELETE 只會帶 `task_id` + `label_id`，足以更新快取。
- UPDATE 事件的 old record 在 RLS 下是否完整，官方文件沒有寫清楚，所以前端
  **只使用 new record**（新值覆蓋快取），不做新舊值比較。

---

## 6. Storage Buckets

| Bucket | 公開 | 路徑規則 | 權限 |
| --- | :-: | --- | --- |
| `avatars` | 是 | `{user_id}/{檔名}` | 只能上傳 / 覆蓋自己資料夾 |
| `workspace-logos` | 是 | `{workspace_id}/{檔名}` | Owner / Admin 可寫 |
| `attachments` | 否 | `{workspace_id}/{task_id}/{檔名}` | 成員可讀（signed URL）；Member 以上可上傳；上傳者或 Admin 可刪 |
