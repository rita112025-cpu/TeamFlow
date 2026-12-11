-- =============================================================================
-- TeamFlow Functions & Triggers
-- -----------------------------------------------------------------------------
-- 1. 權限 helper（RLS 政策使用）
-- 2. 內部工具：寫活動紀錄、發通知、方案上限檢查
-- 3. 各資料表 trigger：資料完整性、自動化副作用
-- 4. 給前端呼叫的 RPC
--
-- 錯誤訊息格式統一為「分類:代碼」（例如 plan_limit:projects），
-- 前端用 errorMessage 對照 i18n 字典顯示中英文訊息。
--
-- 安全注意：
-- * security definer 函式一律 set search_path = ''，所有物件都寫完整 schema，
--   避免 search_path 注入。
-- * 內部函式在檔尾 revoke execute，前端無法直接呼叫。
-- =============================================================================

-- =============================================================================
-- 1. 權限 helper
-- =============================================================================

-- 目前登入者是否為有效（未被停用）的使用者
create or replace function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.is_disabled = false
  );
$$;

-- 目前登入者在指定 workspace 的角色；非成員或已停用回傳 NULL
create or replace function public.workspace_role_of(p_workspace_id uuid)
returns public.workspace_role
language sql
stable
security definer
set search_path = ''
as $$
  select m.role
  from public.workspace_members m
  join public.profiles p on p.id = m.user_id
  where m.workspace_id = p_workspace_id
    and m.user_id = (select auth.uid())
    and p.is_disabled = false;
$$;

-- 是否為 workspace 成員（任何角色，含 viewer）
create or replace function public.is_workspace_member(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.workspace_role_of(p_workspace_id) is not null;
$$;

-- 角色是否「至少」為指定等級。
-- enum 宣告順序為 owner, admin, member, viewer，
-- 因此在 Postgres 的 enum 比較中 owner < admin < member < viewer，
-- 「權限 >= 指定等級」等同「enum 值 <= 指定值」。
create or replace function public.has_workspace_role(
  p_workspace_id uuid,
  p_min_role public.workspace_role
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.workspace_role_of(p_workspace_id) <= p_min_role, false);
$$;

-- 兩位使用者是否同屬某個 workspace（讓成員彼此看得到 profile）
create or replace function public.shares_workspace_with(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspace_members me
    join public.workspace_members other on other.workspace_id = me.workspace_id
    where me.user_id = (select auth.uid())
      and other.user_id = p_user_id
  );
$$;

-- =============================================================================
-- 2. 內部工具
-- =============================================================================

-- 寫入一筆活動紀錄（只在 trigger / RPC 內使用）
create or replace function public.log_activity(
  p_workspace_id uuid,
  p_action       text,
  p_project_id   uuid default null,
  p_task_id      uuid default null,
  p_doc_id       uuid default null,
  p_metadata     jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- workspace 正在被刪除（cascade）時不寫紀錄，避免外鍵錯誤
  if not exists (select 1 from public.workspaces w where w.id = p_workspace_id) then
    return;
  end if;

  insert into public.activities (workspace_id, project_id, task_id, doc_id, actor_id, action, metadata)
  values (p_workspace_id, p_project_id, p_task_id, p_doc_id, auth.uid(), p_action, coalesce(p_metadata, '{}'::jsonb));
end;
$$;

-- 發送一則通知。以下情況自動略過：
-- * 收件人為 NULL
-- * 收件人就是觸發者本人（自己指派給自己不用通知）
-- * 收件人不是該 workspace 成員（防止 @ 任意 user id 騷擾）
create or replace function public.create_notification(
  p_user_id      uuid,
  p_workspace_id uuid,
  p_type         public.notification_type,
  p_task_id      uuid default null,
  p_doc_id       uuid default null,
  p_comment_id   uuid default null,
  p_payload      jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user_id is null or p_user_id = auth.uid() then
    return;
  end if;

  if not exists (
    select 1 from public.workspace_members m
    where m.workspace_id = p_workspace_id and m.user_id = p_user_id
  ) then
    return;
  end if;

  insert into public.notifications (user_id, workspace_id, actor_id, type, task_id, doc_id, comment_id, payload)
  values (p_user_id, p_workspace_id, auth.uid(), p_type, p_task_id, p_doc_id, p_comment_id, coalesce(p_payload, '{}'::jsonb));
end;
$$;

-- 取得 workspace 目前方案的上限設定
create or replace function public.workspace_limits(p_workspace_id uuid)
returns public.plan_limits
language sql
stable
security definer
set search_path = ''
as $$
  select l.*
  from public.workspaces w
  join public.plan_limits l on l.plan = w.plan
  where w.id = p_workspace_id;
$$;

-- =============================================================================
-- 3. Trigger：身分與團隊
-- =============================================================================

-- 新使用者註冊（Email 或 Google OAuth）→ 自動建立 profile。
-- Google OAuth 的 metadata 欄位是 name / picture，Email 註冊由前端傳 full_name。
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
    coalesce(new.raw_user_meta_data ->> 'avatar_url', new.raw_user_meta_data ->> 'picture')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 使用者在 Auth 改了 email（確認後）→ 同步到 profile
create or replace function public.handle_user_email_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set email = coalesce(new.email, '') where id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row
  when (old.email is distinct from new.email)
  execute function public.handle_user_email_change();

-- Workspace 建立後：建立者成為 owner、建立 free 訂閱列
create or replace function public.handle_new_workspace()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.workspace_members (workspace_id, user_id, role)
  values (new.id, new.owner_id, 'owner');

  insert into public.subscriptions (workspace_id, plan, status)
  values (new.id, 'free', 'active');

  -- 讓使用者登入後直接進入新建的 workspace
  update public.profiles set last_workspace_id = new.id where id = new.owner_id;

  return new;
end;
$$;

create trigger workspaces_after_insert
  after insert on public.workspaces
  for each row execute function public.handle_new_workspace();

-- 新增成員前：檢查方案成員上限
create or replace function public.workspace_members_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limits public.plan_limits;
  v_count  integer;
begin
  v_limits := public.workspace_limits(new.workspace_id);

  if v_limits.max_members is not null then
    select count(*) into v_count
    from public.workspace_members m
    where m.workspace_id = new.workspace_id;

    if v_count >= v_limits.max_members then
      raise exception 'plan_limit:members' using errcode = 'P0001';
    end if;
  end if;

  return new;
end;
$$;

create trigger workspace_members_before_insert
  before insert on public.workspace_members
  for each row execute function public.workspace_members_before_insert();

-- 成員異動 → 活動紀錄、角色變更通知
create or replace function public.workspace_members_after_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform public.log_activity(new.workspace_id, 'member.joined',
      p_metadata => jsonb_build_object('user_id', new.user_id, 'role', new.role));

  elsif tg_op = 'UPDATE' and old.role is distinct from new.role then
    perform public.log_activity(new.workspace_id, 'member.role_changed',
      p_metadata => jsonb_build_object('user_id', new.user_id, 'from', old.role, 'to', new.role));
    perform public.create_notification(new.user_id, new.workspace_id, 'role_changed',
      p_payload => jsonb_build_object('from', old.role, 'to', new.role));

  elsif tg_op = 'DELETE' then
    -- workspace 整個被刪除（cascade）時不需處理
    if not exists (select 1 from public.workspaces w where w.id = old.workspace_id) then
      return old;
    end if;
    perform public.log_activity(old.workspace_id, 'member.removed',
      p_metadata => jsonb_build_object('user_id', old.user_id, 'role', old.role));
    -- 被移除的人若把指派任務留著，改成未指派，避免指向非成員
    update public.tasks set assignee_id = null
    where workspace_id = old.workspace_id and assignee_id = old.user_id;
  end if;

  return coalesce(new, old);
end;
$$;

create trigger workspace_members_after_change
  after insert or update or delete on public.workspace_members
  for each row execute function public.workspace_members_after_change();

-- 建立邀請前：成員數 + 未使用的指定信箱邀請不可超過上限；自動帶入邀請人
create or replace function public.workspace_invitations_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limits  public.plan_limits;
  v_members integer;
  v_pending integer;
begin
  new.invited_by := coalesce(auth.uid(), new.invited_by);
  new.email := nullif(lower(trim(new.email)), '');

  v_limits := public.workspace_limits(new.workspace_id);

  if v_limits.max_members is not null then
    select count(*) into v_members from public.workspace_members where workspace_id = new.workspace_id;
    select count(*) into v_pending
    from public.workspace_invitations i
    where i.workspace_id = new.workspace_id
      and i.email is not null
      and i.accepted_at is null
      and i.revoked_at is null
      and i.expires_at > now();

    if v_members + v_pending >= v_limits.max_members then
      raise exception 'plan_limit:members' using errcode = 'P0001';
    end if;
  end if;

  -- 已經是成員就不用邀請
  if new.email is not null and exists (
    select 1 from public.workspace_members m
    join public.profiles p on p.id = m.user_id
    where m.workspace_id = new.workspace_id and lower(p.email) = new.email
  ) then
    raise exception 'invitation:already_member' using errcode = 'P0001';
  end if;

  return new;
end;
$$;

create trigger workspace_invitations_before_insert
  before insert on public.workspace_invitations
  for each row execute function public.workspace_invitations_before_insert();

-- =============================================================================
-- 4. Trigger：專案
-- =============================================================================

-- 新增或「取消封存」專案前：檢查方案專案上限（只計算 active 專案）
create or replace function public.projects_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limits public.plan_limits;
  v_count  integer;
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
  elsif new.workspace_id <> old.workspace_id then
    -- 專案不可搬到其他 workspace
    raise exception 'project:workspace_immutable' using errcode = 'P0001';
  end if;

  if new.status = 'active' and (tg_op = 'INSERT' or old.status <> 'active') then
    v_limits := public.workspace_limits(new.workspace_id);
    if v_limits.max_projects is not null then
      select count(*) into v_count
      from public.projects p
      where p.workspace_id = new.workspace_id and p.status = 'active';

      if v_count >= v_limits.max_projects then
        raise exception 'plan_limit:projects' using errcode = 'P0001';
      end if;
    end if;
  end if;

  return new;
end;
$$;

create trigger projects_before_write
  before insert or update on public.projects
  for each row execute function public.projects_before_write();

-- 專案建立後：建立預設看板欄位 + 活動紀錄；封存 / 刪除也寫紀錄
create or replace function public.projects_after_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.task_statuses (project_id, workspace_id, name, color, category, position) values
      (new.id, new.workspace_id, 'Backlog',     '#94a3b8', 'backlog',     1000),
      (new.id, new.workspace_id, 'Todo',        '#64748b', 'todo',        2000),
      (new.id, new.workspace_id, 'In Progress', '#f59e0b', 'in_progress', 3000),
      (new.id, new.workspace_id, 'In Review',   '#8b5cf6', 'in_progress', 4000),
      (new.id, new.workspace_id, 'Done',        '#22c55e', 'done',        5000);

    perform public.log_activity(new.workspace_id, 'project.created', new.id,
      p_metadata => jsonb_build_object('name', new.name));

  elsif tg_op = 'UPDATE' and old.status <> new.status then
    perform public.log_activity(new.workspace_id,
      case when new.status = 'archived' then 'project.archived' else 'project.restored' end,
      new.id, p_metadata => jsonb_build_object('name', new.name));

  elsif tg_op = 'DELETE' then
    -- 專案已不存在，project_id 留空，名稱存在 metadata
    perform public.log_activity(old.workspace_id, 'project.deleted',
      p_metadata => jsonb_build_object('name', old.name, 'project_id', old.id));
  end if;

  return coalesce(new, old);
end;
$$;

create trigger projects_after_change
  after insert or update or delete on public.projects
  for each row execute function public.projects_after_change();

-- 看板欄位：workspace_id 一律從專案帶入（防止前端偽造）
create or replace function public.task_statuses_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select p.workspace_id into new.workspace_id from public.projects p where p.id = new.project_id;
  if new.workspace_id is null then
    raise exception 'project:not_found' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger task_statuses_before_write
  before insert or update of project_id on public.task_statuses
  for each row execute function public.task_statuses_before_write();

-- =============================================================================
-- 5. Trigger：任務
-- =============================================================================

-- 任務寫入前：
-- * workspace_id 從專案帶入
-- * 驗證狀態欄位屬於同專案、父任務屬於同專案且只允許一層子任務
-- * 驗證指派人是 workspace 成員
-- * 新增時從 workspace 計數器取流水號
-- * 依狀態欄位分類維護 completed_at
create or replace function public.tasks_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_category public.status_category;
begin
  select p.workspace_id into new.workspace_id from public.projects p where p.id = new.project_id;
  if new.workspace_id is null then
    raise exception 'project:not_found' using errcode = 'P0001';
  end if;

  if tg_op = 'UPDATE' and new.workspace_id <> old.workspace_id then
    raise exception 'task:workspace_immutable' using errcode = 'P0001';
  end if;

  select s.category into v_category
  from public.task_statuses s
  where s.id = new.status_id and s.project_id = new.project_id;
  if v_category is null then
    raise exception 'task:invalid_status' using errcode = 'P0001';
  end if;

  if new.parent_id is not null and not exists (
    select 1 from public.tasks t
    where t.id = new.parent_id and t.project_id = new.project_id and t.parent_id is null
  ) then
    raise exception 'task:invalid_parent' using errcode = 'P0001';
  end if;

  -- 有子任務的任務不能再變成別人的子任務（維持只有一層）
  if tg_op = 'UPDATE' and new.parent_id is not null
     and exists (select 1 from public.tasks c where c.parent_id = new.id) then
    raise exception 'task:invalid_parent' using errcode = 'P0001';
  end if;

  if new.assignee_id is not null and not exists (
    select 1 from public.workspace_members m
    where m.workspace_id = new.workspace_id and m.user_id = new.assignee_id
  ) then
    raise exception 'task:assignee_not_member' using errcode = 'P0001';
  end if;

  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
    update public.workspaces
      set task_seq = task_seq + 1
      where id = new.workspace_id
      returning task_seq into new.number;
  else
    -- 流水號與建立者不可修改
    new.number := old.number;
    new.created_by := old.created_by;
  end if;

  if v_category = 'done' then
    new.completed_at := coalesce(new.completed_at, now());
  else
    new.completed_at := null;
  end if;

  return new;
end;
$$;

create trigger tasks_before_write
  before insert or update on public.tasks
  for each row execute function public.tasks_before_write();

-- 任務異動後：寫活動紀錄、發指派通知
create or replace function public.tasks_after_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old_status record;
  v_new_status record;
  v_payload    jsonb;
begin
  if tg_op = 'INSERT' then
    v_payload := jsonb_build_object('task_title', new.title, 'task_number', new.number, 'project_id', new.project_id);

    perform public.log_activity(new.workspace_id, 'task.created', new.project_id, new.id,
      p_metadata => v_payload || jsonb_build_object('parent_id', new.parent_id));

    if new.assignee_id is not null then
      perform public.create_notification(new.assignee_id, new.workspace_id, 'assigned', new.id, p_payload => v_payload);
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    -- 專案正在刪除（cascade）或父任務已被刪除時不逐筆記錄
    if not exists (select 1 from public.projects p where p.id = old.project_id) then
      return old;
    end if;
    if old.parent_id is not null and not exists (select 1 from public.tasks t where t.id = old.parent_id) then
      return old;
    end if;
    -- 任務已不存在，task_id 留空，識別資料存在 metadata
    perform public.log_activity(old.workspace_id, 'task.deleted', old.project_id,
      p_metadata => jsonb_build_object('task_id', old.id, 'task_title', old.title, 'task_number', old.number));
    return old;
  end if;

  -- UPDATE：逐欄比較，只記錄有意義的變更
  v_payload := jsonb_build_object('task_title', new.title, 'task_number', new.number, 'project_id', new.project_id);

  if old.title is distinct from new.title then
    perform public.log_activity(new.workspace_id, 'task.title_changed', new.project_id, new.id,
      p_metadata => v_payload || jsonb_build_object('from', old.title, 'to', new.title));
  end if;

  if old.status_id is distinct from new.status_id then
    select name, category into v_old_status from public.task_statuses where id = old.status_id;
    select name, category into v_new_status from public.task_statuses where id = new.status_id;

    perform public.log_activity(new.workspace_id, 'task.status_changed', new.project_id, new.id,
      p_metadata => v_payload || jsonb_build_object('from', v_old_status.name, 'to', v_new_status.name));

    if v_new_status.category = 'done' and v_old_status.category is distinct from 'done' then
      perform public.log_activity(new.workspace_id, 'task.completed', new.project_id, new.id, p_metadata => v_payload);
    end if;
  end if;

  if old.assignee_id is distinct from new.assignee_id then
    perform public.log_activity(new.workspace_id,
      case when new.assignee_id is null then 'task.unassigned' else 'task.assigned' end,
      new.project_id, new.id,
      p_metadata => v_payload || jsonb_build_object('from', old.assignee_id, 'to', new.assignee_id));

    if new.assignee_id is not null then
      perform public.create_notification(new.assignee_id, new.workspace_id, 'assigned', new.id, p_payload => v_payload);
    end if;
  end if;

  if old.priority is distinct from new.priority then
    perform public.log_activity(new.workspace_id, 'task.priority_changed', new.project_id, new.id,
      p_metadata => v_payload || jsonb_build_object('from', old.priority, 'to', new.priority));
  end if;

  if old.due_date is distinct from new.due_date then
    perform public.log_activity(new.workspace_id, 'task.due_date_changed', new.project_id, new.id,
      p_metadata => v_payload || jsonb_build_object('from', old.due_date, 'to', new.due_date));
  end if;

  return new;
end;
$$;

create trigger tasks_after_change
  after insert or update or delete on public.tasks
  for each row execute function public.tasks_after_change();

-- 任務 ↔ 標籤：workspace_id 從任務帶入，並確認標籤屬於同一 workspace
create or replace function public.task_labels_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select t.workspace_id into new.workspace_id from public.tasks t where t.id = new.task_id;
  if new.workspace_id is null then
    raise exception 'task:not_found' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.labels l where l.id = new.label_id and l.workspace_id = new.workspace_id) then
    raise exception 'label:invalid' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger task_labels_before_insert
  before insert on public.task_labels
  for each row execute function public.task_labels_before_insert();

-- =============================================================================
-- 6. Trigger：留言
-- =============================================================================

-- 留言寫入前：作者固定為登入者、workspace 從任務帶入；編輯時記錄 edited_at
create or replace function public.comments_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.author_id := coalesce(auth.uid(), new.author_id);
    select t.workspace_id into new.workspace_id from public.tasks t where t.id = new.task_id;
    if new.workspace_id is null then
      raise exception 'task:not_found' using errcode = 'P0001';
    end if;
    -- 去除重複的 @ 對象
    new.mentioned_user_ids := array(select distinct unnest(new.mentioned_user_ids));
  else
    -- 不可把留言搬到其他任務或改作者
    new.task_id := old.task_id;
    new.workspace_id := old.workspace_id;
    new.author_id := old.author_id;
    new.created_at := old.created_at;
    -- 編輯時只通知「新增」的 @ 對象，舊的保留
    new.mentioned_user_ids := array(select distinct unnest(new.mentioned_user_ids));
    if new.body is distinct from old.body then
      new.edited_at := now();
    end if;
  end if;
  return new;
end;
$$;

create trigger comments_before_write
  before insert or update on public.comments
  for each row execute function public.comments_before_write();

-- 留言建立 / 編輯後：
-- * 被 @ 的成員收到 mention 通知（編輯時只通知新增的人）
-- * 任務的指派人與建立者收到 comment 通知（已被 @ 的不重複通知）
create or replace function public.comments_after_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task      record;
  v_payload   jsonb;
  v_user_id   uuid;
  v_new_ments uuid[];
begin
  select id, title, number, project_id, assignee_id, created_by
    into v_task
  from public.tasks where id = new.task_id;

  v_payload := jsonb_build_object(
    'task_title', v_task.title,
    'task_number', v_task.number,
    'project_id', v_task.project_id,
    'excerpt', left(new.body, 140)
  );

  if tg_op = 'INSERT' then
    v_new_ments := new.mentioned_user_ids;
  else
    v_new_ments := array(select unnest(new.mentioned_user_ids) except select unnest(old.mentioned_user_ids));
  end if;

  foreach v_user_id in array v_new_ments loop
    perform public.create_notification(v_user_id, new.workspace_id, 'mention', new.task_id, null, new.id, v_payload);
  end loop;

  if tg_op = 'INSERT' then
    perform public.log_activity(new.workspace_id, 'comment.created', v_task.project_id, new.task_id,
      p_metadata => v_payload || jsonb_build_object('comment_id', new.id));

    -- 指派人與建立者（可能是同一人，用 distinct 去重）
    for v_user_id in
      select distinct u from unnest(array[v_task.assignee_id, v_task.created_by]) as u
      where u is not null and not (u = any (new.mentioned_user_ids))
    loop
      perform public.create_notification(v_user_id, new.workspace_id, 'comment', new.task_id, null, new.id, v_payload);
    end loop;
  end if;

  return new;
end;
$$;

create trigger comments_after_change
  after insert or update on public.comments
  for each row execute function public.comments_after_change();

-- =============================================================================
-- 7. Trigger：附件
-- =============================================================================

-- 附件寫入前：上傳者固定為登入者、workspace 從任務帶入、檢查儲存空間上限、
-- 確認 storage_path 落在正確的 {workspace_id}/{task_id}/ 資料夾
create or replace function public.attachments_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limits public.plan_limits;
  v_used   bigint;
begin
  new.uploaded_by := coalesce(auth.uid(), new.uploaded_by);
  select t.workspace_id into new.workspace_id from public.tasks t where t.id = new.task_id;
  if new.workspace_id is null then
    raise exception 'task:not_found' using errcode = 'P0001';
  end if;

  if new.storage_path not like (new.workspace_id::text || '/' || new.task_id::text || '/%') then
    raise exception 'attachment:invalid_path' using errcode = 'P0001';
  end if;

  v_limits := public.workspace_limits(new.workspace_id);
  if v_limits.max_storage_mb is not null then
    select coalesce(sum(a.size_bytes), 0) into v_used
    from public.attachments a where a.workspace_id = new.workspace_id;

    if v_used + new.size_bytes > v_limits.max_storage_mb::bigint * 1024 * 1024 then
      raise exception 'plan_limit:storage' using errcode = 'P0001';
    end if;
  end if;

  return new;
end;
$$;

create trigger attachments_before_insert
  before insert on public.attachments
  for each row execute function public.attachments_before_insert();

create or replace function public.attachments_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project_id uuid;
begin
  select project_id into v_project_id from public.tasks where id = new.task_id;
  perform public.log_activity(new.workspace_id, 'attachment.added', v_project_id, new.task_id,
    p_metadata => jsonb_build_object('file_name', new.file_name, 'attachment_id', new.id));
  return new;
end;
$$;

create trigger attachments_after_insert
  after insert on public.attachments
  for each row execute function public.attachments_after_insert();

-- =============================================================================
-- 8. Trigger：文件
-- =============================================================================

-- 文件寫入前：記錄建立者 / 最後編輯者；父頁面與專案必須在同一 workspace
create or replace function public.docs_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
  else
    if new.workspace_id <> old.workspace_id then
      raise exception 'doc:workspace_immutable' using errcode = 'P0001';
    end if;
    new.created_by := old.created_by;
  end if;
  new.updated_by := coalesce(auth.uid(), new.updated_by);

  if new.parent_id is not null and not exists (
    select 1 from public.docs d where d.id = new.parent_id and d.workspace_id = new.workspace_id
  ) then
    raise exception 'doc:invalid_parent' using errcode = 'P0001';
  end if;

  if new.project_id is not null and not exists (
    select 1 from public.projects p where p.id = new.project_id and p.workspace_id = new.workspace_id
  ) then
    raise exception 'doc:invalid_project' using errcode = 'P0001';
  end if;

  return new;
end;
$$;

create trigger docs_before_write
  before insert or update on public.docs
  for each row execute function public.docs_before_write();

create or replace function public.docs_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.log_activity(new.workspace_id, 'doc.created', new.project_id, null, new.id,
    jsonb_build_object('title', new.title));
  return new;
end;
$$;

create trigger docs_after_insert
  after insert on public.docs
  for each row execute function public.docs_after_insert();

-- 文件 ↔ 任務連結：workspace 從文件帶入，任務必須同 workspace
create or replace function public.doc_task_links_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.created_by := coalesce(auth.uid(), new.created_by);
  select d.workspace_id into new.workspace_id from public.docs d where d.id = new.doc_id;
  if new.workspace_id is null then
    raise exception 'doc:not_found' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.tasks t where t.id = new.task_id and t.workspace_id = new.workspace_id) then
    raise exception 'task:not_found' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger doc_task_links_before_insert
  before insert on public.doc_task_links
  for each row execute function public.doc_task_links_before_insert();

-- =============================================================================
-- 9. RPC（前端可呼叫）
-- =============================================================================

-- 邀請頁預覽：未登入也能看到「誰邀請你加入哪個 workspace」
create or replace function public.get_invitation_preview(p_token text)
returns table (
  workspace_name text,
  workspace_slug text,
  workspace_logo text,
  inviter_name   text,
  role           public.workspace_role,
  email          text,
  status         text  -- valid | expired | revoked | used
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    w.name,
    w.slug,
    w.logo_url,
    coalesce(p.full_name, p.email),
    i.role,
    i.email,
    case
      when i.revoked_at is not null then 'revoked'
      when i.email is not null and i.accepted_at is not null then 'used'
      when i.expires_at <= now() then 'expired'
      else 'valid'
    end
  from public.workspace_invitations i
  join public.workspaces w on w.id = i.workspace_id
  left join public.profiles p on p.id = i.invited_by
  where i.token = p_token;
$$;

-- 接受邀請：驗證 token → 加入成員 → 通知邀請人。回傳 workspace id。
-- 已經是成員時直接回傳（冪等），方便使用者重複點連結。
create or replace function public.accept_invitation(p_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_inv   public.workspace_invitations;
  v_email text;
  v_confirmed timestamptz;
begin
  if v_uid is null then
    raise exception 'auth:required' using errcode = 'P0001';
  end if;
  if not public.is_active_user() then
    raise exception 'auth:disabled' using errcode = 'P0001';
  end if;

  select * into v_inv from public.workspace_invitations where token = p_token for update;

  if v_inv.id is null then
    raise exception 'invitation:not_found' using errcode = 'P0001';
  end if;
  if v_inv.revoked_at is not null then
    raise exception 'invitation:revoked' using errcode = 'P0001';
  end if;

  -- 已是成員 → 冪等回傳
  if exists (select 1 from public.workspace_members where workspace_id = v_inv.workspace_id and user_id = v_uid) then
    return v_inv.workspace_id;
  end if;

  if v_inv.expires_at <= now() then
    raise exception 'invitation:expired' using errcode = 'P0001';
  end if;

  if v_inv.email is not null then
    if v_inv.accepted_at is not null then
      raise exception 'invitation:used' using errcode = 'P0001';
    end if;

    select u.email, u.email_confirmed_at into v_email, v_confirmed from auth.users u where u.id = v_uid;
    if lower(v_email) <> v_inv.email then
      raise exception 'invitation:email_mismatch' using errcode = 'P0001';
    end if;
    if v_confirmed is null then
      raise exception 'auth:email_not_confirmed' using errcode = 'P0001';
    end if;
  end if;

  -- 成員上限檢查由 workspace_members_before_insert trigger 處理
  insert into public.workspace_members (workspace_id, user_id, role)
  values (v_inv.workspace_id, v_uid, v_inv.role);

  -- 指定信箱的邀請為一次性；公開連結可重複使用直到過期或撤銷
  if v_inv.email is not null then
    update public.workspace_invitations
      set accepted_at = now(), accepted_by = v_uid
      where id = v_inv.id;
  end if;

  update public.profiles set last_workspace_id = v_inv.workspace_id where id = v_uid;

  perform public.create_notification(v_inv.invited_by, v_inv.workspace_id, 'invite_accepted',
    p_payload => jsonb_build_object('user_id', v_uid));

  return v_inv.workspace_id;
end;
$$;

-- 轉移 Owner：只有目前 owner 能呼叫，原 owner 降為 admin
create or replace function public.transfer_workspace_ownership(p_workspace_id uuid, p_new_owner_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if public.workspace_role_of(p_workspace_id) is distinct from 'owner' then
    raise exception 'permission:denied' using errcode = 'P0001';
  end if;
  if p_new_owner_id = v_uid then
    return;
  end if;
  if not exists (
    select 1 from public.workspace_members m
    join public.profiles p on p.id = m.user_id
    where m.workspace_id = p_workspace_id and m.user_id = p_new_owner_id and p.is_disabled = false
  ) then
    raise exception 'member:not_found' using errcode = 'P0001';
  end if;

  -- 先降級舊 owner，才不會違反「一個 workspace 只有一位 owner」的唯一索引
  update public.workspace_members set role = 'admin'
    where workspace_id = p_workspace_id and user_id = v_uid;
  update public.workspace_members set role = 'owner'
    where workspace_id = p_workspace_id and user_id = p_new_owner_id;
  update public.workspaces set owner_id = p_new_owner_id
    where id = p_workspace_id;
end;
$$;

-- 全域搜尋（Command Palette 用）：同時搜任務與文件。
-- security invoker → 套用呼叫者的 RLS，搜不到沒權限的資料。
create or replace function public.search_workspace(
  p_workspace_id uuid,
  p_query        text,
  p_limit        integer default 20
)
returns table (
  kind        text,     -- task | doc
  id          uuid,
  title       text,
  project_id  uuid,
  number      integer,
  rank        real
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  -- 跳脫 LIKE 萬用字元，避免使用者輸入 % 或 _ 造成非預期比對
  v_like text := '%' || replace(replace(replace(trim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  v_tsq  tsquery := websearch_to_tsquery('simple', trim(p_query));
begin
  if coalesce(trim(p_query), '') = '' then
    return;
  end if;

  return query
  select * from (
    select 'task'::text, t.id, t.title, t.project_id, t.number,
           greatest(ts_rank(t.search_vector, v_tsq), extensions.similarity(t.title, p_query))::real
    from public.tasks t
    where t.workspace_id = p_workspace_id
      and (t.title ilike v_like or t.search_vector @@ v_tsq)
    union all
    select 'doc'::text, d.id, d.title, d.project_id, null::integer,
           greatest(ts_rank(d.search_vector, v_tsq), extensions.similarity(d.title, p_query))::real
    from public.docs d
    where d.workspace_id = p_workspace_id
      and d.is_archived = false
      and (d.title ilike v_like or d.search_vector @@ v_tsq)
  ) r
  order by 6 desc
  limit least(greatest(p_limit, 1), 50);
end;
$$;

-- =============================================================================
-- 10. 函式執行權限
-- =============================================================================
-- Supabase 預設把 public schema 函式的 execute 授權給 anon / authenticated，
-- 內部工具必須收回，避免前端直接呼叫 log_activity 偽造紀錄或亂發通知。
revoke execute on function public.log_activity(uuid, text, uuid, uuid, uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.create_notification(uuid, uuid, public.notification_type, uuid, uuid, uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.workspace_limits(uuid) from public, anon;

-- 需登入才能用的 RPC
revoke execute on function public.accept_invitation(text) from public, anon;
revoke execute on function public.transfer_workspace_ownership(uuid, uuid) from public, anon;
revoke execute on function public.search_workspace(uuid, text, integer) from public, anon;
grant execute on function public.accept_invitation(text) to authenticated;
grant execute on function public.transfer_workspace_ownership(uuid, uuid) to authenticated;
grant execute on function public.search_workspace(uuid, text, integer) to authenticated;
grant execute on function public.workspace_limits(uuid) to authenticated;

-- 邀請預覽允許未登入
grant execute on function public.get_invitation_preview(text) to anon, authenticated;
