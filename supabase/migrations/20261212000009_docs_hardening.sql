-- =============================================================================
-- TeamFlow migration 000009：文件（docs）強化
-- -----------------------------------------------------------------------------
-- 1. 內容與圖示長度上限（避免單篇文件塞爆資料庫 / 頻寬）
-- 2. 禁止巢狀頁面形成循環（A 的上層是 B、B 的上層又是 A，畫面與遞迴查詢都會出問題）
-- =============================================================================
alter table public.docs
  add constraint docs_content_len_chk check (char_length(content) <= 200000),
  add constraint docs_icon_len_chk check (icon is null or char_length(icon) <= 16);

create or replace function public.docs_prevent_cycle()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.parent_id is null then
    return new;
  end if;

  if new.parent_id = new.id or exists (
    with recursive ancestors as (
      select d.id, d.parent_id from public.docs d where d.id = new.parent_id
      union all
      select d.id, d.parent_id from public.docs d join ancestors a on d.id = a.parent_id
    )
    select 1 from ancestors where id = new.id
  ) then
    raise exception 'doc:cycle' using errcode = 'P0001';
  end if;

  return new;
end;
$$;

create trigger docs_prevent_cycle
  before update of parent_id on public.docs
  for each row execute function public.docs_prevent_cycle();
