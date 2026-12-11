-- =============================================================================
-- TeamFlow migration 000006：第二次安全審查修正
-- -----------------------------------------------------------------------------
-- 1. workspace_storage_available 重新開放給 authenticated
--    （Storage 上傳政策以呼叫者身分執行，000005 收回權限會讓所有附件上傳失敗；
--     函式只回傳 true / false，不洩漏用量數字）
-- 2. 防止 Member 透過「把別人的任務改成自己任務的子任務，再刪掉自己的任務」
--    連帶刪除別人的任務（ON DELETE CASCADE 不受 RLS 限制）
-- 3. 封存的專案在資料庫層也是唯讀：任務、標籤、留言、附件、看板欄位的寫入政策
--    都加上 project_is_active 檢查
--
-- 關於第 2 點的作法：
--   沒有採用「BEFORE DELETE 時非建立者就擋下」，因為那會讓 Member 刪不掉
--   自己的任務，只要隊友在底下加過子任務（連帶刪除的子任務也會觸發檢查）。
--   改為在源頭擋住：非 Admin 只能變更「自己建立的任務」的 parent_id，
--   這樣別人的任務不可能被掛到自己的任務下面；
--   隊友自己在你的任務底下建立子任務，則屬於正常的「刪父任務會刪子任務」。
--
-- 關於第 3 點：
--   放在 RLS 政策而不是 trigger，因為連帶刪除（cascade）不套用 RLS，
--   所以 Admin 仍然可以直接刪除已封存的專案。
-- =============================================================================

-- =============================================================================
-- 1. 儲存額度檢查函式開放給 authenticated
-- =============================================================================
grant execute on function public.workspace_storage_available(uuid) to authenticated;

-- =============================================================================
-- 2. 子任務改掛限制：非 Admin 只能改自己建立的任務的 parent_id
-- =============================================================================
create or replace function public.tasks_guard_reparent()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- service role / 系統內部更新（auth.uid() 為 null）不受限
  if auth.uid() is not null
     and new.parent_id is distinct from old.parent_id
     and old.created_by is distinct from auth.uid()
     and not public.has_workspace_role(old.workspace_id, 'admin') then
    raise exception 'task:reparent_forbidden' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger tasks_guard_reparent
  before update of parent_id on public.tasks
  for each row execute function public.tasks_guard_reparent();

-- =============================================================================
-- 3. 封存專案唯讀
-- =============================================================================

-- 專案是否為進行中（不存在也回 false）
create or replace function public.project_is_active(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.status = 'active' from public.projects p where p.id = p_project_id),
    false
  );
$$;

-- 任務所屬的專案是否為進行中
create or replace function public.task_project_is_active(p_task_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.status = 'active'
       from public.tasks t
       join public.projects p on p.id = t.project_id
      where t.id = p_task_id),
    false
  );
$$;

revoke execute on function public.project_is_active(uuid) from public, anon;
revoke execute on function public.task_project_is_active(uuid) from public, anon;
grant execute on function public.project_is_active(uuid) to authenticated;
grant execute on function public.task_project_is_active(uuid) to authenticated;

-- ---------- task_statuses（看板欄位，Admin 以上）----------
drop policy if exists "task_statuses_insert_admin" on public.task_statuses;
drop policy if exists "task_statuses_update_admin" on public.task_statuses;
drop policy if exists "task_statuses_delete_admin" on public.task_statuses;

create policy "task_statuses_insert_admin" on public.task_statuses
  for insert to authenticated
  with check (public.has_workspace_role(workspace_id, 'admin') and public.project_is_active(project_id));

create policy "task_statuses_update_admin" on public.task_statuses
  for update to authenticated
  using (public.has_workspace_role(workspace_id, 'admin') and public.project_is_active(project_id))
  with check (public.has_workspace_role(workspace_id, 'admin') and public.project_is_active(project_id));

create policy "task_statuses_delete_admin" on public.task_statuses
  for delete to authenticated
  using (public.has_workspace_role(workspace_id, 'admin') and public.project_is_active(project_id));

-- ---------- tasks ----------
drop policy if exists "tasks_insert_member" on public.tasks;
drop policy if exists "tasks_update_member" on public.tasks;
drop policy if exists "tasks_delete_admin_or_creator" on public.tasks;

create policy "tasks_insert_member" on public.tasks
  for insert to authenticated
  with check (public.has_workspace_role(workspace_id, 'member') and public.project_is_active(project_id));

create policy "tasks_update_member" on public.tasks
  for update to authenticated
  using (public.has_workspace_role(workspace_id, 'member') and public.project_is_active(project_id))
  with check (public.has_workspace_role(workspace_id, 'member') and public.project_is_active(project_id));

-- Admin 以上可刪任何任務；Member 只能刪自己建立的；封存專案內都不能刪
create policy "tasks_delete_admin_or_creator" on public.tasks
  for delete to authenticated
  using (
    public.project_is_active(project_id)
    and (
      public.has_workspace_role(workspace_id, 'admin')
      or (public.has_workspace_role(workspace_id, 'member') and created_by = (select auth.uid()))
    )
  );

-- ---------- task_labels ----------
drop policy if exists "task_labels_insert_member" on public.task_labels;
drop policy if exists "task_labels_delete_member" on public.task_labels;

create policy "task_labels_insert_member" on public.task_labels
  for insert to authenticated
  with check (public.has_workspace_role(workspace_id, 'member') and public.task_project_is_active(task_id));

create policy "task_labels_delete_member" on public.task_labels
  for delete to authenticated
  using (public.has_workspace_role(workspace_id, 'member') and public.task_project_is_active(task_id));

-- ---------- comments ----------
drop policy if exists "comments_insert_member" on public.comments;
drop policy if exists "comments_update_author" on public.comments;
drop policy if exists "comments_delete_author_or_admin" on public.comments;

create policy "comments_insert_member" on public.comments
  for insert to authenticated
  with check (
    public.has_workspace_role(workspace_id, 'member')
    and author_id = (select auth.uid())
    and public.task_project_is_active(task_id)
  );

create policy "comments_update_author" on public.comments
  for update to authenticated
  using (
    author_id = (select auth.uid())
    and public.has_workspace_role(workspace_id, 'member')
    and public.task_project_is_active(task_id)
  )
  with check (
    author_id = (select auth.uid())
    and public.has_workspace_role(workspace_id, 'member')
    and public.task_project_is_active(task_id)
  );

create policy "comments_delete_author_or_admin" on public.comments
  for delete to authenticated
  using (
    public.task_project_is_active(task_id)
    and (
      (author_id = (select auth.uid()) and public.has_workspace_role(workspace_id, 'member'))
      or public.has_workspace_role(workspace_id, 'admin')
    )
  );

-- ---------- attachments（資料列）----------
drop policy if exists "attachments_insert_member" on public.attachments;
drop policy if exists "attachments_delete_uploader_or_admin" on public.attachments;

create policy "attachments_insert_member" on public.attachments
  for insert to authenticated
  with check (
    public.has_workspace_role(workspace_id, 'member')
    and uploaded_by = (select auth.uid())
    and public.task_project_is_active(task_id)
  );

create policy "attachments_delete_uploader_or_admin" on public.attachments
  for delete to authenticated
  using (
    public.task_project_is_active(task_id)
    and (
      (uploaded_by = (select auth.uid()) and public.has_workspace_role(workspace_id, 'member'))
      or public.has_workspace_role(workspace_id, 'admin')
    )
  );

-- ---------- attachments（Storage 實體檔案）----------
-- 上傳：額度檢查（000005）+ 專案必須進行中
-- 注意：額度檢查沒有上鎖，同時上傳 N 個檔案時，Storage 用量最多可能超出
--       N 個檔案的大小；但 attachments 資料列寫入時會上鎖精確檢查，
--       超出的檔案不會成為正式附件，並在一天內被孤兒清理排程刪除。
drop policy if exists "attachments_obj_insert_member" on storage.objects;
create policy "attachments_obj_insert_member" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'attachments'
    and public.has_workspace_role(public.try_uuid((storage.foldername(name))[1]), 'member')
    and exists (
      select 1 from public.tasks t
      where t.id = public.try_uuid((storage.foldername(name))[2])
        and t.workspace_id = public.try_uuid((storage.foldername(name))[1])
    )
    and public.task_project_is_active(public.try_uuid((storage.foldername(name))[2]))
    and coalesce(public.workspace_storage_available(public.try_uuid((storage.foldername(name))[1])), false)
  );

-- 刪除：封存專案的附件檔案也不能刪（否則資料列還在但檔案消失）
drop policy if exists "attachments_obj_delete_uploader_or_admin" on storage.objects;
create policy "attachments_obj_delete_uploader_or_admin" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'attachments'
    and public.task_project_is_active(public.try_uuid((storage.foldername(name))[2]))
    and (
      (owner_id = (select auth.uid())::text
        and public.has_workspace_role(public.try_uuid((storage.foldername(name))[1]), 'member'))
      or public.has_workspace_role(public.try_uuid((storage.foldername(name))[1]), 'admin')
    )
  );
