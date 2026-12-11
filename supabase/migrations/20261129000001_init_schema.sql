-- =============================================================================
-- TeamFlow 初始 Schema
-- -----------------------------------------------------------------------------
-- 本檔建立：extensions、enum 型別、所有資料表、索引。
-- 權限 helper 與 trigger 在 000002，RLS 在 000003，Storage / Realtime 在 000004。
-- 設計說明請見 docs/DATABASE.md。
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Extensions
-- -----------------------------------------------------------------------------
-- pgcrypto：gen_random_uuid()、gen_random_bytes() 產生邀請 token
create extension if not exists pgcrypto with schema extensions;
-- pg_trgm：三元組索引，讓中文標題的 ILIKE '%關鍵字%' 搜尋也能走索引
create extension if not exists pg_trgm with schema extensions;

-- -----------------------------------------------------------------------------
-- Enum 型別
-- -----------------------------------------------------------------------------
-- Workspace 內角色，權限由高到低：owner > admin > member > viewer
create type public.workspace_role as enum ('owner', 'admin', 'member', 'viewer');

-- 訂閱方案
create type public.plan_tier as enum ('free', 'pro', 'team');

-- 計費週期
create type public.billing_interval as enum ('month', 'year');

-- 與 Stripe Subscription.status 一一對應
create type public.subscription_status as enum (
  'trialing', 'active', 'past_due', 'canceled',
  'incomplete', 'incomplete_expired', 'unpaid', 'paused'
);

-- 專案狀態
create type public.project_status as enum ('active', 'archived');

-- 看板欄位的語意分類：讓每個專案自訂欄位名稱，但系統仍能判斷「是否完成」
create type public.status_category as enum ('backlog', 'todo', 'in_progress', 'done', 'canceled');

-- 任務優先級
create type public.task_priority as enum ('none', 'low', 'medium', 'high', 'urgent');

-- 通知類型
create type public.notification_type as enum (
  'mention',          -- 在留言中被 @
  'assigned',         -- 被指派任務
  'comment',          -- 自己建立 / 被指派的任務有新留言
  'invite_accepted',  -- 自己發出的邀請被接受
  'role_changed',     -- 自己在 workspace 的角色被修改
  'billing'           -- 付款失敗等計費事件（通知 owner）
);

-- -----------------------------------------------------------------------------
-- 通用：自動更新 updated_at
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- =============================================================================
-- 1. 身分與團隊
-- =============================================================================

-- 使用者公開資料，與 auth.users 一對一
create table public.profiles (
  id                uuid primary key references auth.users (id) on delete cascade,
  email             text not null,
  full_name         text,
  avatar_url        text,
  locale            text not null default 'zh-TW' check (locale in ('zh-TW', 'en')),
  theme             text not null default 'system' check (theme in ('light', 'dark', 'system')),
  -- 平台管理員（Admin 後台）；一般使用者無法修改此欄位（見 000003 欄位權限）
  is_platform_admin boolean not null default false,
  -- 被平台管理員停用；為 true 時所有 RLS helper 都回傳 false
  is_disabled       boolean not null default false,
  -- 上次進入的 workspace，登入後直接導向
  last_workspace_id uuid,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index profiles_email_idx on public.profiles (lower(email));

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- 方案上限設定表：NULL 代表無上限。調整方案只需改資料。
create table public.plan_limits (
  plan            public.plan_tier primary key,
  max_projects    integer check (max_projects is null or max_projects > 0),
  max_members     integer check (max_members is null or max_members > 0),
  max_storage_mb  integer check (max_storage_mb is null or max_storage_mb > 0)
);

insert into public.plan_limits (plan, max_projects, max_members, max_storage_mb) values
  ('free', 3,    5,    500),
  ('pro',  null, 20,   10240),
  ('team', null, null, 102400);

-- Workspace（租戶邊界）
create table public.workspaces (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 80),
  -- URL 用代稱，例如 /w/acme；只允許小寫英數與連字號
  slug        text not null unique check (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$'),
  logo_url    text,
  owner_id    uuid not null references public.profiles (id) on delete restrict,
  -- 目前方案；只由 Stripe webhook（service role）更新
  plan        public.plan_tier not null default 'free' references public.plan_limits (plan),
  -- 任務流水號計數器，產生 TF-1、TF-2 ...
  task_seq    integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index workspaces_owner_idx on public.workspaces (owner_id);

create trigger workspaces_set_updated_at
  before update on public.workspaces
  for each row execute function public.set_updated_at();

-- profiles.last_workspace_id 的外鍵（workspaces 建好後才能加）
alter table public.profiles
  add constraint profiles_last_workspace_fk
  foreign key (last_workspace_id) references public.workspaces (id) on delete set null;

-- Workspace 成員與角色
create table public.workspace_members (
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  role          public.workspace_role not null default 'member',
  joined_at     timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

-- 反查「我加入了哪些 workspace」
create index workspace_members_user_idx on public.workspace_members (user_id);
-- 確保每個 workspace 只有一位 owner
create unique index workspace_members_one_owner_idx
  on public.workspace_members (workspace_id) where role = 'owner';

-- 邀請連結
create table public.workspace_invitations (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  -- 有值：只有該 email 的使用者能接受；NULL：任何人拿到連結都能加入
  email         text,
  -- 邀請不可直接給 owner 角色
  role          public.workspace_role not null default 'member' check (role <> 'owner'),
  -- URL-safe 的隨機 token（32 bytes → base64url）
  token         text not null unique
                default translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/=', '-_'),
  invited_by    uuid references public.profiles (id) on delete set null,
  expires_at    timestamptz not null default (now() + interval '7 days'),
  accepted_at   timestamptz,
  accepted_by   uuid references public.profiles (id) on delete set null,
  revoked_at    timestamptz,
  created_at    timestamptz not null default now()
);

create index workspace_invitations_workspace_idx on public.workspace_invitations (workspace_id);
create index workspace_invitations_email_idx on public.workspace_invitations (lower(email));

-- =============================================================================
-- 2. 計費
-- =============================================================================

-- 與 Stripe 同步的訂閱狀態，一個 workspace 一列
create table public.subscriptions (
  id                      uuid primary key default gen_random_uuid(),
  workspace_id            uuid not null unique references public.workspaces (id) on delete cascade,
  stripe_customer_id      text unique,
  stripe_subscription_id  text unique,
  stripe_price_id         text,
  plan                    public.plan_tier not null default 'free',
  interval                public.billing_interval,
  status                  public.subscription_status not null default 'active',
  current_period_start    timestamptz,
  current_period_end      timestamptz,
  -- 使用者按下取消後為 true，週期結束才真正降回 free
  cancel_at_period_end    boolean not null default false,
  canceled_at             timestamptz,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

create trigger subscriptions_set_updated_at
  before update on public.subscriptions
  for each row execute function public.set_updated_at();

-- Stripe webhook 冪等紀錄：同一事件重送時，insert 會撞 PK 而跳過
create table public.stripe_events (
  id            text primary key,
  type          text not null,
  processed_at  timestamptz not null default now()
);

-- =============================================================================
-- 3. 專案與任務
-- =============================================================================

create table public.projects (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 100),
  description   text,
  color         text not null default '#6366f1' check (color ~ '^#[0-9a-fA-F]{6}$'),
  icon          text,
  -- 任務編號前綴，例如 TF → TF-42
  key           text not null default 'TF' check (key ~ '^[A-Z][A-Z0-9]{0,5}$'),
  status        public.project_status not null default 'active',
  position      double precision not null default 0,
  created_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index projects_workspace_idx on public.projects (workspace_id, status, position);

create trigger projects_set_updated_at
  before update on public.projects
  for each row execute function public.set_updated_at();

-- 看板欄位（每個專案可自訂）
create table public.task_statuses (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.projects (id) on delete cascade,
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 40),
  color         text not null default '#94a3b8' check (color ~ '^#[0-9a-fA-F]{6}$'),
  category      public.status_category not null default 'todo',
  position      double precision not null default 0,
  created_at    timestamptz not null default now()
);

create index task_statuses_project_idx on public.task_statuses (project_id, position);

create table public.tasks (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  project_id    uuid not null references public.projects (id) on delete cascade,
  -- 欄位被刪除時不允許孤兒任務：應用層先把任務移到其他欄位再刪。
  -- 用 no action（語句結束才檢查）而非 restrict，刪除整個專案時 cascade 才不會被擋。
  status_id     uuid not null references public.task_statuses (id) on delete no action,
  -- 子任務：指向父任務；父任務刪除時子任務一起刪
  parent_id     uuid references public.tasks (id) on delete cascade,
  -- workspace 內流水號，由 trigger 從 workspaces.task_seq 取號
  number        integer not null default 0,
  title         text not null check (char_length(title) between 1 and 300),
  -- Markdown 內容
  description   text not null default '',
  priority      public.task_priority not null default 'none',
  assignee_id   uuid references public.profiles (id) on delete set null,
  start_date    date,
  due_date      date,
  -- Kanban 同欄排序；拖拉時取前後兩筆中間值
  position      double precision not null default 0,
  completed_at  timestamptz,
  created_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  -- 全文搜尋向量（simple 設定對中英文都可用，中文另靠 pg_trgm 補強）
  search_vector tsvector generated always as (
    setweight(to_tsvector('simple', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(description, '')), 'B')
  ) stored,
  -- 開始日不得晚於截止日（Timeline 視圖依賴這個前提）
  constraint tasks_date_range_chk check (start_date is null or due_date is null or start_date <= due_date),
  -- 自己不能是自己的父任務
  constraint tasks_parent_not_self_chk check (parent_id is null or parent_id <> id)
);

-- workspace 內任務編號唯一
create unique index tasks_workspace_number_idx on public.tasks (workspace_id, number);
-- Board 視圖：依專案 + 欄位 + 排序讀取
create index tasks_board_idx on public.tasks (project_id, status_id, position);
-- 「指派給我的任務」
create index tasks_assignee_idx on public.tasks (assignee_id) where assignee_id is not null;
-- Calendar / Timeline 視圖
create index tasks_due_date_idx on public.tasks (project_id, due_date) where due_date is not null;
-- 子任務查詢
create index tasks_parent_idx on public.tasks (parent_id) where parent_id is not null;
-- 全文搜尋
create index tasks_search_idx on public.tasks using gin (search_vector);
-- 中文 / 部分字串模糊搜尋
create index tasks_title_trgm_idx on public.tasks using gin (title extensions.gin_trgm_ops);

create trigger tasks_set_updated_at
  before update on public.tasks
  for each row execute function public.set_updated_at();

-- 標籤（屬於 workspace，跨專案共用）
create table public.labels (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 40),
  color         text not null default '#64748b' check (color ~ '^#[0-9a-fA-F]{6}$'),
  created_at    timestamptz not null default now(),
  unique (workspace_id, name)
);

-- 任務 ↔ 標籤（多對多）
create table public.task_labels (
  task_id       uuid not null references public.tasks (id) on delete cascade,
  label_id      uuid not null references public.labels (id) on delete cascade,
  -- 冗餘 workspace_id，讓 RLS 與 Realtime filter 不用 join
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  primary key (task_id, label_id)
);

create index task_labels_label_idx on public.task_labels (label_id);
create index task_labels_workspace_idx on public.task_labels (workspace_id);

-- 留言
create table public.comments (
  id                  uuid primary key default gen_random_uuid(),
  workspace_id        uuid not null references public.workspaces (id) on delete cascade,
  task_id             uuid not null references public.tasks (id) on delete cascade,
  author_id           uuid references public.profiles (id) on delete set null,
  -- Markdown 內容
  body                text not null check (char_length(body) between 1 and 20000),
  -- 前端解析 @ 後送入；trigger 只會通知其中屬於同 workspace 的成員
  mentioned_user_ids  uuid[] not null default '{}',
  edited_at           timestamptz,
  created_at          timestamptz not null default now()
);

create index comments_task_idx on public.comments (task_id, created_at);

-- 附件 metadata（實體檔案在 Storage attachments bucket）
create table public.attachments (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  task_id       uuid not null references public.tasks (id) on delete cascade,
  uploaded_by   uuid references public.profiles (id) on delete set null,
  -- 格式：{workspace_id}/{task_id}/{uuid}-{檔名}
  storage_path  text not null unique,
  file_name     text not null,
  mime_type     text not null default 'application/octet-stream',
  -- 單檔上限 50MB
  size_bytes    bigint not null check (size_bytes > 0 and size_bytes <= 52428800),
  created_at    timestamptz not null default now()
);

create index attachments_task_idx on public.attachments (task_id);
create index attachments_workspace_idx on public.attachments (workspace_id);

-- =============================================================================
-- 4. 文件
-- =============================================================================

create table public.docs (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  -- 可選：歸屬於某個專案
  project_id    uuid references public.projects (id) on delete set null,
  -- 巢狀頁面
  parent_id     uuid references public.docs (id) on delete cascade,
  title         text not null default '未命名文件' check (char_length(title) <= 200),
  icon          text,
  -- Markdown 內容
  content       text not null default '',
  position      double precision not null default 0,
  is_archived   boolean not null default false,
  created_by    uuid references public.profiles (id) on delete set null,
  updated_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  search_vector tsvector generated always as (
    setweight(to_tsvector('simple', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(content, '')), 'B')
  ) stored,
  constraint docs_parent_not_self_chk check (parent_id is null or parent_id <> id)
);

create index docs_tree_idx on public.docs (workspace_id, parent_id, position);
create index docs_project_idx on public.docs (project_id) where project_id is not null;
create index docs_search_idx on public.docs using gin (search_vector);
create index docs_title_trgm_idx on public.docs using gin (title extensions.gin_trgm_ops);

create trigger docs_set_updated_at
  before update on public.docs
  for each row execute function public.set_updated_at();

-- 文件 ↔ 任務雙向連結
create table public.doc_task_links (
  doc_id        uuid not null references public.docs (id) on delete cascade,
  task_id       uuid not null references public.tasks (id) on delete cascade,
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  created_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  primary key (doc_id, task_id)
);

create index doc_task_links_task_idx on public.doc_task_links (task_id);

-- =============================================================================
-- 5. 活動紀錄與通知
-- =============================================================================

-- 全站 Activity Feed + 任務活動紀錄；只由 trigger 寫入
create table public.activities (
  id            bigint generated always as identity primary key,
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  project_id    uuid references public.projects (id) on delete cascade,
  -- 任務被刪除後仍保留「task.deleted」紀錄，所以用 set null
  task_id       uuid references public.tasks (id) on delete set null,
  doc_id        uuid references public.docs (id) on delete set null,
  actor_id      uuid references public.profiles (id) on delete set null,
  -- 例如 task.created、task.status_changed（完整列表見 docs/DATABASE.md）
  action        text not null,
  -- 前後值與顯示用快照，例如 {"from":"Todo","to":"Done","task_title":"..."}
  metadata      jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now()
);

create index activities_workspace_feed_idx on public.activities (workspace_id, created_at desc);
create index activities_task_idx on public.activities (task_id, created_at desc) where task_id is not null;
create index activities_project_idx on public.activities (project_id, created_at desc) where project_id is not null;

-- 通知中心
create table public.notifications (
  id            uuid primary key default gen_random_uuid(),
  -- 收件人
  user_id       uuid not null references public.profiles (id) on delete cascade,
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  actor_id      uuid references public.profiles (id) on delete set null,
  type          public.notification_type not null,
  task_id       uuid references public.tasks (id) on delete cascade,
  doc_id        uuid references public.docs (id) on delete cascade,
  comment_id    uuid references public.comments (id) on delete cascade,
  -- 顯示用快照（任務標題、留言摘要等），避免列表頁再 join
  payload       jsonb not null default '{}'::jsonb,
  read_at       timestamptz,
  created_at    timestamptz not null default now()
);

-- 通知列表與未讀數
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;
