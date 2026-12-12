-- =============================================================================
-- TeamFlow migration 000008：Realtime Presence 的授權
-- -----------------------------------------------------------------------------
-- Presence 使用 private channel `workspace:{workspace_id}`。
-- private channel 能不能加入、能不能送出 presence，由 realtime.messages 的 RLS 決定；
-- 沒有政策時 private channel 一律拒絕。這裡只允許該 workspace 的成員：
--   * select：接收其他人的 presence
--   * insert：送出自己的 presence（track）
-- 且限定 extension = 'presence'，不開放 broadcast。
--
-- 本機 / 舊版環境若沒有 realtime.messages，就略過（不影響其他功能）。
-- =============================================================================
do $$
begin
  if to_regclass('realtime.messages') is null then
    raise notice 'realtime.messages 不存在，略過 Presence 授權政策';
    return;
  end if;

  execute 'alter table realtime.messages enable row level security';

  execute 'drop policy if exists "workspace_presence_select" on realtime.messages';
  execute $policy$
    create policy "workspace_presence_select" on realtime.messages
      for select to authenticated
      using (
        realtime.messages.extension = 'presence'
        and (select realtime.topic()) like 'workspace:%'
        and public.is_workspace_member(public.try_uuid(split_part((select realtime.topic()), ':', 2)))
      )
  $policy$;

  execute 'drop policy if exists "workspace_presence_insert" on realtime.messages';
  execute $policy$
    create policy "workspace_presence_insert" on realtime.messages
      for insert to authenticated
      with check (
        realtime.messages.extension = 'presence'
        and (select realtime.topic()) like 'workspace:%'
        and public.is_workspace_member(public.try_uuid(split_part((select realtime.topic()), ':', 2)))
      )
  $policy$;
end
$$;
