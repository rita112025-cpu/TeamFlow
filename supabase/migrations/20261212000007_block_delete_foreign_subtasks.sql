-- =============================================================================
-- TeamFlow migration 000007：Member 不能刪除「底下有別人建立的子任務」的父任務
-- -----------------------------------------------------------------------------
-- 000006 的取捨是：隊友在你的任務底下建立子任務後，你刪父任務會連帶刪掉它。
-- 這與「Member 只能刪自己的任務」不一致，且刪除無法復原，所以改成擋下：
-- 非 Admin 刪除父任務時，只要底下有別人（或已刪除帳號者）建立的子任務就拒絕，
-- 需由 Admin 處理。
--
-- 專案 / workspace 被刪除造成的連帶刪除不受影響：
-- 連帶刪除時所屬專案已不存在，檢查直接略過。
-- =============================================================================
create or replace function public.tasks_before_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- service role / 系統內部刪除不受限
  if auth.uid() is null then
    return old;
  end if;

  -- 專案已被刪除（cascade）時略過
  if not exists (select 1 from public.projects p where p.id = old.project_id) then
    return old;
  end if;

  if old.parent_id is null
     and not public.has_workspace_role(old.workspace_id, 'admin')
     and exists (
       select 1 from public.tasks c
       where c.parent_id = old.id
         and c.created_by is distinct from auth.uid()
     ) then
    raise exception 'task:delete_has_foreign_subtasks' using errcode = 'P0001';
  end if;

  return old;
end;
$$;

create trigger tasks_before_delete
  before delete on public.tasks
  for each row execute function public.tasks_before_delete();
