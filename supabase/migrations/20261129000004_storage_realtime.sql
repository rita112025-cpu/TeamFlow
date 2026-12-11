-- =============================================================================
-- TeamFlow Storage & Realtime
-- -----------------------------------------------------------------------------
-- Storage buckets：
--   avatars          公開  {user_id}/{檔名}                 只能寫自己的資料夾
--   workspace-logos  公開  {workspace_id}/{檔名}            Admin 以上可寫
--   attachments      私有  {workspace_id}/{task_id}/{檔名}  成員可讀（signed URL）、Member 以上可傳
--
-- Realtime：把需要即時同步的資料表加入 supabase_realtime publication。
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 工具：安全地把字串轉 uuid，格式錯誤回傳 NULL（避免 policy 因轉型錯誤而拋例外）
-- -----------------------------------------------------------------------------
create or replace function public.try_uuid(p_value text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  return p_value::uuid;
exception when invalid_text_representation then
  return null;
end;
$$;

-- -----------------------------------------------------------------------------
-- Buckets
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('avatars',         'avatars',         true,  2097152,  array['image/png', 'image/jpeg', 'image/webp', 'image/gif']),
  ('workspace-logos', 'workspace-logos', true,  2097152,  array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']),
  ('attachments',     'attachments',     false, 52428800, null)
on conflict (id) do update set
  public             = excluded.public,
  file_size_limit    = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- -----------------------------------------------------------------------------
-- avatars：公開 bucket 的讀取走 public URL 不需 policy；
-- upsert（覆蓋舊頭貼）需要 select + insert + update 三種權限。
-- -----------------------------------------------------------------------------
create policy "avatars_select_own" on storage.objects
  for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "avatars_insert_own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "avatars_update_own" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "avatars_delete_own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- -----------------------------------------------------------------------------
-- workspace-logos：Admin 以上可上傳 / 覆蓋 / 刪除
-- -----------------------------------------------------------------------------
create policy "logos_select_member" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'workspace-logos'
    and public.is_workspace_member(public.try_uuid((storage.foldername(name))[1]))
  );

create policy "logos_insert_admin" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'workspace-logos'
    and public.has_workspace_role(public.try_uuid((storage.foldername(name))[1]), 'admin')
  );

create policy "logos_update_admin" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'workspace-logos'
    and public.has_workspace_role(public.try_uuid((storage.foldername(name))[1]), 'admin')
  )
  with check (
    bucket_id = 'workspace-logos'
    and public.has_workspace_role(public.try_uuid((storage.foldername(name))[1]), 'admin')
  );

create policy "logos_delete_admin" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'workspace-logos'
    and public.has_workspace_role(public.try_uuid((storage.foldername(name))[1]), 'admin')
  );

-- -----------------------------------------------------------------------------
-- attachments（私有）：
--   讀取：workspace 成員（前端以 createSignedUrl 產生暫時連結）
--   上傳：Member 以上，且第二層資料夾必須是同 workspace 的任務
--   刪除：上傳者本人或 Admin 以上
-- -----------------------------------------------------------------------------
create policy "attachments_obj_select_member" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'attachments'
    and public.is_workspace_member(public.try_uuid((storage.foldername(name))[1]))
  );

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
  );

create policy "attachments_obj_delete_uploader_or_admin" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'attachments'
    and (
      (owner_id = (select auth.uid())::text
        and public.has_workspace_role(public.try_uuid((storage.foldername(name))[1]), 'member'))
      or public.has_workspace_role(public.try_uuid((storage.foldername(name))[1]), 'admin')
    )
  );

-- =============================================================================
-- Realtime
-- =============================================================================
-- Supabase 專案預設已有 supabase_realtime publication；自架或本機環境若沒有就建立
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end;
$$;

alter publication supabase_realtime add table
  public.tasks,
  public.task_statuses,
  public.task_labels,
  public.comments,
  public.attachments,
  public.projects,
  public.docs,
  public.doc_task_links,
  public.activities,
  public.notifications,
  public.workspace_members;

-- replica identity full：讓 UPDATE 事件的 old record 帶較完整的欄位。
-- 注意（官方文件）：資料表啟用 RLS 時，DELETE 事件的 old record 只會有主鍵，
-- 且 DELETE 事件不套用 RLS 過濾。因此前端處理 DELETE 一律「只用 id 從快取移除」，
-- 不依賴舊資料內容（詳見 docs/DATABASE.md §5）。
alter table public.tasks             replica identity full;
alter table public.task_statuses     replica identity full;
alter table public.task_labels       replica identity full;
alter table public.comments          replica identity full;
alter table public.attachments       replica identity full;
alter table public.projects          replica identity full;
alter table public.docs              replica identity full;
alter table public.doc_task_links    replica identity full;
alter table public.workspace_members replica identity full;
