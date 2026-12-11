-- =============================================================================
-- 20261211000005_security_hardening.sql
-- -----------------------------------------------------------------------------
-- 第 1～4 步安全審查的修正（不修改已發布的 000001～000004，讓已套用的資料庫也能升級）
--
--   [高] 1. 建立 workspace 可自帶 plan → 欄位層級 INSERT 權限 + BEFORE INSERT 強制 free
--           同理限制 invitations / tasks / comments / attachments / projects / task_statuses
--           可寫入的欄位，系統欄位（token、completed_at、number…）前端一律不能指定
--   [中] 2. 有付費訂閱的 workspace 可被直接刪除 → BEFORE DELETE trigger 擋下
--   [中] 3. 儲存空間上限可繞過 →
--           a. Storage 上傳政策改用「實際檔案大小總和」檢查額度（不再信任前端）
--           b. attachments 的 size_bytes / mime_type 改從 storage.objects 讀真實值
--           c. 孤兒檔案（資料列已刪、檔案還在）由 list_orphan_attachments() 找出，
--              /api/cron/storage-cleanup 每天用 Storage API 刪除
--   [低] 6. 上限檢查先計數再寫入，併發時可能超量 → 檢查前鎖住 workspaces 該列
--   [低] 7. task_statuses 直接改 workspace_id 不會被修正 → trigger 改為所有 UPDATE 都觸發
--   [低] 11. workspace-logos 允許 SVG（可夾帶腳本）→ 從 bucket 移除 image/svg+xml
-- =============================================================================

-- =============================================================================
-- [高] 1. 欄位層級 INSERT / UPDATE 權限
-- -----------------------------------------------------------------------------
-- revoke 整張表再 grant 指定欄位：前端送出白名單以外的欄位會被 Postgres 直接拒絕
-- （permission denied），其餘欄位使用預設值或由 trigger 決定。
-- =============================================================================

-- workspaces：plan 只能由 Stripe webhook（service role）更新；task_seq 只由 trigger 遞增
revoke insert on public.workspaces from anon, authenticated;
grant insert (name, slug, logo_url, owner_id) on public.workspaces to authenticated;

-- workspace_invitations：token、expires_at、accepted_*、revoked_at 都由系統決定
revoke insert on public.workspace_invitations from anon, authenticated;
grant insert (workspace_id, email, role) on public.workspace_invitations to authenticated;

-- projects：created_by 由 trigger 帶入
revoke insert, update on public.projects from anon, authenticated;
grant insert (workspace_id, name, description, color, icon, key, status, position) on public.projects to authenticated;
grant update (name, description, color, icon, key, status, position) on public.projects to authenticated;

-- task_statuses：workspace_id 由 trigger 從專案帶入
revoke insert, update on public.task_statuses from anon, authenticated;
grant insert (project_id, name, color, category, position) on public.task_statuses to authenticated;
grant update (name, color, category, position) on public.task_statuses to authenticated;

-- tasks：number、completed_at、created_by、workspace_id 都由 trigger 決定；不允許搬到別的專案
revoke insert, update on public.tasks from anon, authenticated;
grant insert (project_id, status_id, parent_id, title, description, priority, assignee_id, start_date, due_date, position)
  on public.tasks to authenticated;
grant update (status_id, parent_id, title, description, priority, assignee_id, start_date, due_date, position)
  on public.tasks to authenticated;

-- comments：edited_at、workspace_id 由 trigger 決定
revoke insert, update on public.comments from anon, authenticated;
grant insert (task_id, body, mentioned_user_ids, author_id) on public.comments to authenticated;
grant update (body, mentioned_user_ids) on public.comments to authenticated;

-- attachments：size_bytes / mime_type 雖可傳入，但 trigger 會以實際檔案覆蓋（見 3b）
revoke insert on public.attachments from anon, authenticated;
grant insert (task_id, storage_path, file_name, mime_type, size_bytes, uploaded_by) on public.attachments to authenticated;

-- 第二層防線：即使權限設定日後被誤改，新 workspace 也一定從免費方案開始
create or replace function public.workspaces_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.plan := 'free';
  new.task_seq := 0;
  return new;
end;
$$;

create trigger workspaces_before_insert
  before insert on public.workspaces
  for each row execute function public.workspaces_before_insert();

-- =============================================================================
-- [中] 2. 有進行中付費訂閱時不可刪除 workspace
-- -----------------------------------------------------------------------------
-- 否則 subscriptions 會被 cascade 刪除，但 Stripe 端仍持續扣款。
-- 已設定「期末取消」（cancel_at_period_end）的訂閱不會再扣款，允許刪除。
-- =============================================================================
create or replace function public.workspaces_before_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.subscriptions s
    where s.workspace_id = old.id
      and s.plan <> 'free'
      and s.status in ('active', 'trialing', 'past_due', 'unpaid')
      and not s.cancel_at_period_end
  ) then
    raise exception 'billing:active_subscription' using errcode = 'P0001';
  end if;
  return old;
end;
$$;

create trigger workspaces_before_delete
  before delete on public.workspaces
  for each row execute function public.workspaces_before_delete();

-- =============================================================================
-- [低] 6. 上限檢查加鎖
-- -----------------------------------------------------------------------------
-- 成員 / 邀請 / 專案 / 附件的 trigger 都透過 workspace_limits() 取上限，
-- 在這裡以 FOR UPDATE 鎖住 workspaces 該列：同一 workspace 的上限檢查改為排隊執行，
-- 交易結束（commit / rollback）自動釋放，不會出現兩個請求同時通過計數而超量。
-- 因為會上鎖，函式改為 volatile，並收回前端直接呼叫的權限（前端沒有使用）。
-- =============================================================================
create or replace function public.workspace_limits(p_workspace_id uuid)
returns public.plan_limits
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_plan   public.plan_tier;
  v_limits public.plan_limits;
begin
  select w.plan into v_plan from public.workspaces w where w.id = p_workspace_id for update;
  select l.* into v_limits from public.plan_limits l where l.plan = v_plan;
  return v_limits;
end;
$$;

revoke execute on function public.workspace_limits(uuid) from public, anon, authenticated;

-- =============================================================================
-- [低] 7. task_statuses：任何 UPDATE 都重新由專案帶入 workspace_id
-- =============================================================================
drop trigger if exists task_statuses_before_write on public.task_statuses;
create trigger task_statuses_before_write
  before insert or update on public.task_statuses
  for each row execute function public.task_statuses_before_write();

-- =============================================================================
-- [中] 3. 儲存空間額度
-- =============================================================================

-- 某 workspace 在 attachments bucket 的實際用量（bytes），以 Storage 檔案為準。
-- 包含尚未被清除的孤兒檔案，因此「只上傳檔案、不寫資料列」也無法繞過額度。
create or replace function public.workspace_storage_used(p_workspace_id uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum((o.metadata ->> 'size')::bigint), 0)
  from storage.objects o
  where o.bucket_id = 'attachments'
    and o.name like p_workspace_id::text || '/%';
$$;

-- 上傳前檢查：目前用量尚未達上限才允許再上傳（不上鎖，供 Storage 政策使用）。
-- 單檔上限 50MB（bucket 設定），因此最多超出一個檔案；
-- 寫入 attachments 資料列時會再以精確值檢查，超過就拒絕（前端會刪掉剛上傳的檔案）。
create or replace function public.workspace_storage_available(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select l.max_storage_mb is null
      or public.workspace_storage_used(p_workspace_id) < l.max_storage_mb::bigint * 1024 * 1024
  from public.workspaces w
  join public.plan_limits l on l.plan = w.plan
  where w.id = p_workspace_id;
$$;

revoke execute on function public.workspace_storage_used(uuid) from public, anon, authenticated;
revoke execute on function public.workspace_storage_available(uuid) from public, anon, authenticated;

-- 3a. Storage 上傳政策加上額度檢查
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
    and coalesce(public.workspace_storage_available(public.try_uuid((storage.foldername(name))[1])), false)
  );

-- 3b. attachments 資料列：檔案必須已上傳，大小與格式以 Storage 實際值為準
create or replace function public.attachments_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limits public.plan_limits;
  v_size   bigint;
  v_mime   text;
begin
  new.uploaded_by := coalesce(auth.uid(), new.uploaded_by);
  select t.workspace_id into new.workspace_id from public.tasks t where t.id = new.task_id;
  if new.workspace_id is null then
    raise exception 'task:not_found' using errcode = 'P0001';
  end if;

  if new.storage_path not like (new.workspace_id::text || '/' || new.task_id::text || '/%') then
    raise exception 'attachment:invalid_path' using errcode = 'P0001';
  end if;

  select (o.metadata ->> 'size')::bigint, o.metadata ->> 'mimetype'
    into v_size, v_mime
  from storage.objects o
  where o.bucket_id = 'attachments' and o.name = new.storage_path;

  if v_size is null then
    raise exception 'attachment:file_missing' using errcode = 'P0001';
  end if;

  new.size_bytes := v_size;
  new.mime_type := coalesce(nullif(v_mime, ''), 'application/octet-stream');

  -- 加鎖取上限（見 [低] 6）；Storage 用量已包含這個新檔案
  v_limits := public.workspace_limits(new.workspace_id);
  if v_limits.max_storage_mb is not null
     and public.workspace_storage_used(new.workspace_id) > v_limits.max_storage_mb::bigint * 1024 * 1024 then
    raise exception 'plan_limit:storage' using errcode = 'P0001';
  end if;

  return new;
end;
$$;

-- 3c. 孤兒檔案清單：attachments bucket 中沒有對應資料列、且上傳超過 1 小時的檔案
-- （1 小時緩衝：避免把「剛上傳、資料列還沒寫入」的檔案誤刪）
-- 附件、任務、專案、workspace 被刪除後，檔案都會變成孤兒，由排程呼叫 Storage API 刪除。
-- 注意：不能在 SQL 直接 delete storage.objects（實體檔案不會被移除），必須走 Storage API。
create or replace function public.list_orphan_attachments(p_limit integer default 1000)
returns table (name text)
language sql
stable
security definer
set search_path = ''
as $$
  select o.name
  from storage.objects o
  where o.bucket_id = 'attachments'
    and o.created_at < now() - interval '1 hour'
    and not exists (select 1 from public.attachments a where a.storage_path = o.name)
  order by o.created_at
  limit least(greatest(p_limit, 1), 1000);
$$;

-- 只有伺服器（service role）可以呼叫
revoke execute on function public.list_orphan_attachments(integer) from public, anon, authenticated;
grant execute on function public.list_orphan_attachments(integer) to service_role;

-- =============================================================================
-- [低] 11. workspace-logos 不再接受 SVG
-- -----------------------------------------------------------------------------
-- SVG 可以內嵌 <script>，放在公開 bucket 直接開啟網址時會執行。
-- =============================================================================
update storage.buckets
set allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp']
where id = 'workspace-logos';
