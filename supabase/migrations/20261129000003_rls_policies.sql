-- =============================================================================
-- TeamFlow Row Level Security
-- -----------------------------------------------------------------------------
-- 權限矩陣（docs/DATABASE.md §4）在這裡真正被強制：
--   viewer  → 只能讀
--   member  → 可建立 / 編輯任務、留言、附件、文件
--   admin   → 另可管理專案、看板欄位、標籤、成員、邀請、workspace 設定、查看帳單
--   owner   → 另可刪除 workspace（升降級訂閱在 Server Action 檢查 owner）
--
-- 寫入類的系統資料（activities、notifications 的建立、subscriptions）
-- 沒有 insert policy，只能由 trigger（security definer）或 service role 寫入。
--
-- 效能：auth.uid() 一律包成 (select auth.uid())，讓 Postgres 每個查詢只算一次。
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 啟用 RLS
-- -----------------------------------------------------------------------------
alter table public.profiles              enable row level security;
alter table public.plan_limits           enable row level security;
alter table public.workspaces            enable row level security;
alter table public.workspace_members     enable row level security;
alter table public.workspace_invitations enable row level security;
alter table public.subscriptions         enable row level security;
alter table public.stripe_events         enable row level security;
alter table public.projects              enable row level security;
alter table public.task_statuses         enable row level security;
alter table public.tasks                 enable row level security;
alter table public.labels                enable row level security;
alter table public.task_labels           enable row level security;
alter table public.comments              enable row level security;
alter table public.attachments           enable row level security;
alter table public.docs                  enable row level security;
alter table public.doc_task_links        enable row level security;
alter table public.activities            enable row level security;
alter table public.notifications         enable row level security;

-- -----------------------------------------------------------------------------
-- 欄位層級權限：敏感欄位前端無法修改
-- -----------------------------------------------------------------------------
-- profiles：不能自己改 is_platform_admin / is_disabled / email
revoke update on public.profiles from anon, authenticated;
grant update (full_name, avatar_url, locale, theme, last_workspace_id) on public.profiles to authenticated;

-- workspaces：plan、task_seq、owner_id 只能經由 webhook / trigger / RPC 修改
revoke update on public.workspaces from anon, authenticated;
grant update (name, slug, logo_url) on public.workspaces to authenticated;

-- workspace_members：只能改角色
revoke update on public.workspace_members from anon, authenticated;
grant update (role) on public.workspace_members to authenticated;

-- workspace_invitations：只能撤銷
revoke update on public.workspace_invitations from anon, authenticated;
grant update (revoked_at) on public.workspace_invitations to authenticated;

-- notifications：只能標記已讀
revoke update on public.notifications from anon, authenticated;
grant update (read_at) on public.notifications to authenticated;

-- 系統表：前端完全不可寫
revoke insert, update, delete on public.subscriptions, public.stripe_events, public.activities, public.plan_limits
  from anon, authenticated;
revoke insert on public.notifications from anon, authenticated;

-- =============================================================================
-- profiles
-- =============================================================================
-- 看得到自己，以及同 workspace 的成員（指派人選單、頭貼顯示需要）
create policy "profiles_select_self_or_teammate" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or public.shares_workspace_with(id));

create policy "profiles_update_self" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- =============================================================================
-- plan_limits（定價頁公開讀取）
-- =============================================================================
create policy "plan_limits_select_all" on public.plan_limits
  for select to anon, authenticated
  using (true);

-- =============================================================================
-- workspaces
-- =============================================================================
-- owner_id 條件：建立時 insert ... returning 會在 owner 成員列（AFTER trigger）
-- 寫入前就做 select 檢查，沒有這條前端 insert().select() 會失敗
create policy "workspaces_select_member" on public.workspaces
  for select to authenticated
  using (
    public.is_workspace_member(id)
    or (owner_id = (select auth.uid()) and public.is_active_user())
  );

-- 任何有效使用者都能建立 workspace，但 owner 必須是自己
create policy "workspaces_insert_self_owner" on public.workspaces
  for insert to authenticated
  with check (owner_id = (select auth.uid()) and public.is_active_user());

create policy "workspaces_update_admin" on public.workspaces
  for update to authenticated
  using (public.has_workspace_role(id, 'admin'))
  with check (public.has_workspace_role(id, 'admin'));

create policy "workspaces_delete_owner" on public.workspaces
  for delete to authenticated
  using (public.has_workspace_role(id, 'owner'));

-- =============================================================================
-- workspace_members
-- 新增成員只能透過 workspace 建立 trigger 或 accept_invitation RPC，因此沒有 insert policy。
-- =============================================================================
create policy "members_select_member" on public.workspace_members
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

-- Admin 以上可改角色；不能動 owner 那一列，也不能把人升成 owner（請用轉移 RPC）
create policy "members_update_admin" on public.workspace_members
  for update to authenticated
  using (public.has_workspace_role(workspace_id, 'admin') and role <> 'owner')
  with check (public.has_workspace_role(workspace_id, 'admin') and role <> 'owner');

-- Admin 以上可移除非 owner 成員；成員可自行離開（owner 需先轉移才能離開）
create policy "members_delete_admin_or_self" on public.workspace_members
  for delete to authenticated
  using (
    role <> 'owner'
    and (
      public.has_workspace_role(workspace_id, 'admin')
      or user_id = (select auth.uid())
    )
  );

-- =============================================================================
-- workspace_invitations（僅 Admin 以上管理；被邀請人走 RPC 不需直接讀表）
-- =============================================================================
create policy "invitations_select_admin" on public.workspace_invitations
  for select to authenticated
  using (public.has_workspace_role(workspace_id, 'admin'));

create policy "invitations_insert_admin" on public.workspace_invitations
  for insert to authenticated
  with check (public.has_workspace_role(workspace_id, 'admin'));

create policy "invitations_update_admin" on public.workspace_invitations
  for update to authenticated
  using (public.has_workspace_role(workspace_id, 'admin'))
  with check (public.has_workspace_role(workspace_id, 'admin'));

create policy "invitations_delete_admin" on public.workspace_invitations
  for delete to authenticated
  using (public.has_workspace_role(workspace_id, 'admin'));

-- =============================================================================
-- subscriptions（Admin 以上可看帳單；寫入只有 service role）
-- =============================================================================
create policy "subscriptions_select_admin" on public.subscriptions
  for select to authenticated
  using (public.has_workspace_role(workspace_id, 'admin'));

-- stripe_events：沒有任何 policy → 只有 service role 能存取

-- =============================================================================
-- projects / task_statuses / labels（成員可讀，Admin 以上管理）
-- =============================================================================
create policy "projects_select_member" on public.projects
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

create policy "projects_insert_admin" on public.projects
  for insert to authenticated
  with check (public.has_workspace_role(workspace_id, 'admin'));

create policy "projects_update_admin" on public.projects
  for update to authenticated
  using (public.has_workspace_role(workspace_id, 'admin'))
  with check (public.has_workspace_role(workspace_id, 'admin'));

create policy "projects_delete_admin" on public.projects
  for delete to authenticated
  using (public.has_workspace_role(workspace_id, 'admin'));

create policy "task_statuses_select_member" on public.task_statuses
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

create policy "task_statuses_insert_admin" on public.task_statuses
  for insert to authenticated
  with check (public.has_workspace_role(workspace_id, 'admin'));

create policy "task_statuses_update_admin" on public.task_statuses
  for update to authenticated
  using (public.has_workspace_role(workspace_id, 'admin'))
  with check (public.has_workspace_role(workspace_id, 'admin'));

create policy "task_statuses_delete_admin" on public.task_statuses
  for delete to authenticated
  using (public.has_workspace_role(workspace_id, 'admin'));

create policy "labels_select_member" on public.labels
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

create policy "labels_insert_admin" on public.labels
  for insert to authenticated
  with check (public.has_workspace_role(workspace_id, 'admin'));

create policy "labels_update_admin" on public.labels
  for update to authenticated
  using (public.has_workspace_role(workspace_id, 'admin'))
  with check (public.has_workspace_role(workspace_id, 'admin'));

create policy "labels_delete_admin" on public.labels
  for delete to authenticated
  using (public.has_workspace_role(workspace_id, 'admin'));

-- =============================================================================
-- tasks
-- workspace_id 由 tasks_before_write trigger 從 project 帶入，
-- WITH CHECK 在 BEFORE trigger 之後才評估，所以檢查的是真正的 workspace。
-- =============================================================================
create policy "tasks_select_member" on public.tasks
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

create policy "tasks_insert_member" on public.tasks
  for insert to authenticated
  with check (public.has_workspace_role(workspace_id, 'member'));

create policy "tasks_update_member" on public.tasks
  for update to authenticated
  using (public.has_workspace_role(workspace_id, 'member'))
  with check (public.has_workspace_role(workspace_id, 'member'));

-- Admin 以上可刪任何任務；Member 只能刪自己建立的
create policy "tasks_delete_admin_or_creator" on public.tasks
  for delete to authenticated
  using (
    public.has_workspace_role(workspace_id, 'admin')
    or (public.has_workspace_role(workspace_id, 'member') and created_by = (select auth.uid()))
  );

-- =============================================================================
-- task_labels（Member 以上可貼 / 撕標籤）
-- =============================================================================
create policy "task_labels_select_member" on public.task_labels
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

create policy "task_labels_insert_member" on public.task_labels
  for insert to authenticated
  with check (public.has_workspace_role(workspace_id, 'member'));

create policy "task_labels_delete_member" on public.task_labels
  for delete to authenticated
  using (public.has_workspace_role(workspace_id, 'member'));

-- =============================================================================
-- comments
-- =============================================================================
create policy "comments_select_member" on public.comments
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

create policy "comments_insert_member" on public.comments
  for insert to authenticated
  with check (
    public.has_workspace_role(workspace_id, 'member')
    and author_id = (select auth.uid())
  );

-- 只能編輯自己的留言
create policy "comments_update_author" on public.comments
  for update to authenticated
  using (author_id = (select auth.uid()) and public.has_workspace_role(workspace_id, 'member'))
  with check (author_id = (select auth.uid()) and public.has_workspace_role(workspace_id, 'member'));

-- 作者可刪自己的；Admin 以上可刪任何人的
create policy "comments_delete_author_or_admin" on public.comments
  for delete to authenticated
  using (
    (author_id = (select auth.uid()) and public.has_workspace_role(workspace_id, 'member'))
    or public.has_workspace_role(workspace_id, 'admin')
  );

-- =============================================================================
-- attachments
-- =============================================================================
create policy "attachments_select_member" on public.attachments
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

create policy "attachments_insert_member" on public.attachments
  for insert to authenticated
  with check (
    public.has_workspace_role(workspace_id, 'member')
    and uploaded_by = (select auth.uid())
  );

create policy "attachments_delete_uploader_or_admin" on public.attachments
  for delete to authenticated
  using (
    (uploaded_by = (select auth.uid()) and public.has_workspace_role(workspace_id, 'member'))
    or public.has_workspace_role(workspace_id, 'admin')
  );

-- =============================================================================
-- docs / doc_task_links
-- =============================================================================
create policy "docs_select_member" on public.docs
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

create policy "docs_insert_member" on public.docs
  for insert to authenticated
  with check (public.has_workspace_role(workspace_id, 'member'));

create policy "docs_update_member" on public.docs
  for update to authenticated
  using (public.has_workspace_role(workspace_id, 'member'))
  with check (public.has_workspace_role(workspace_id, 'member'));

-- 建立者或 Admin 以上可刪除
create policy "docs_delete_creator_or_admin" on public.docs
  for delete to authenticated
  using (
    (created_by = (select auth.uid()) and public.has_workspace_role(workspace_id, 'member'))
    or public.has_workspace_role(workspace_id, 'admin')
  );

create policy "doc_task_links_select_member" on public.doc_task_links
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

create policy "doc_task_links_insert_member" on public.doc_task_links
  for insert to authenticated
  with check (public.has_workspace_role(workspace_id, 'member'));

create policy "doc_task_links_delete_member" on public.doc_task_links
  for delete to authenticated
  using (public.has_workspace_role(workspace_id, 'member'));

-- =============================================================================
-- activities（成員可讀；寫入只由 trigger）
-- =============================================================================
create policy "activities_select_member" on public.activities
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

-- =============================================================================
-- notifications（只看得到自己的；可標記已讀、刪除）
-- =============================================================================
create policy "notifications_select_own" on public.notifications
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "notifications_update_own" on public.notifications
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "notifications_delete_own" on public.notifications
  for delete to authenticated
  using (user_id = (select auth.uid()));
