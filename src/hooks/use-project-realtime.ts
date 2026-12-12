// =============================================================================
// useProjectRealtime：專案頁的即時同步
// -----------------------------------------------------------------------------
// 訂閱 Postgres Changes，把別人的變更直接寫進 TanStack Query 快取；
// 四種視圖都從同一份快取衍生，所以看板、列表、行事曆、時間軸會一起即時更新。
//
// 設計重點（見 docs/DATABASE.md §5）：
// - INSERT / UPDATE 有 RLS 過濾，可以用 filter 縮小範圍，並使用 payload.new 覆蓋快取。
// - DELETE 在啟用 RLS 的表只帶主鍵、且不能加 filter，所以另外單獨訂閱，
//   只用 id 從快取移除，不讀其他欄位。
// - 用 updated_at 擋掉過期事件，避免舊事件蓋掉較新的本地（樂觀）資料。
// - 斷線重連後事件可能漏接，重新連上時整批重新抓取。
// =============================================================================
"use client";

import { useEffect } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js";

import type { Project } from "@/hooks/queries/use-projects";
import type { Task, TaskStatus } from "@/hooks/queries/use-tasks";
import { queryKeys } from "@/lib/query-keys";
import { createClient } from "@/lib/supabase/client";
import type { Tables } from "@/types/database";

type TaskRecord = Tables<"tasks">;
type TaskLabelRecord = Tables<"task_labels">;

/** 任務留言 / 附件 / 活動紀錄的快取以 ["task", taskId, kind] 為 key；刪除事件沒有 task_id 時用 kind 整批失效 */
function invalidateTaskDetail(queryClient: QueryClient, kind: "comments" | "attachments" | "activity", taskId?: string): void {
  void queryClient.invalidateQueries({
    queryKey: ["task"],
    predicate: (query) => query.queryKey[2] === kind && (!taskId || query.queryKey[1] === taskId),
  });
}

function applyTaskUpsert(queryClient: QueryClient, projectId: string, record: TaskRecord): void {
  const row = { ...record } as Partial<TaskRecord>;
  delete row.search_vector;
  const incoming = row as Omit<TaskRecord, "search_vector">;

  queryClient.setQueryData<Task[]>(queryKeys.tasks(projectId), (tasks) => {
    if (!tasks) return tasks;
    const existing = tasks.find((task) => task.id === incoming.id);
    if (!existing) return [...tasks, { ...incoming, labelIds: [] }];
    // 事件比本地資料舊就忽略
    if (existing.updated_at > incoming.updated_at) return tasks;
    // 標籤由 task_labels 事件維護，payload 沒有，保留原本的
    return tasks.map((task) => (task.id === incoming.id ? { ...incoming, labelIds: existing.labelIds } : task));
  });
}

export function useProjectRealtime(projectId: string, workspaceId: string): void {
  const queryClient = useQueryClient();

  useEffect(() => {
    const supabase = createClient();
    let hasConnected = false;

    const refetchAll = (): void => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.tasks(projectId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.statuses(projectId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.project(projectId) });
      invalidateTaskDetail(queryClient, "comments");
      invalidateTaskDetail(queryClient, "attachments");
      invalidateTaskDetail(queryClient, "activity");
    };

    const channel = supabase
      .channel(`project:${projectId}`)
      // ---------- 任務 ----------
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "tasks", filter: `project_id=eq.${projectId}` },
        (payload: RealtimePostgresChangesPayload<TaskRecord>) => {
          if (payload.eventType === "DELETE") return;
          applyTaskUpsert(queryClient, projectId, payload.new);
          void queryClient.invalidateQueries({ queryKey: queryKeys.projectProgress(workspaceId) });
          invalidateTaskDetail(queryClient, "activity", payload.new.id);
        },
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "tasks" },
        (payload: RealtimePostgresChangesPayload<TaskRecord>) => {
          const id = (payload.old as Partial<TaskRecord>).id;
          if (!id) return;
          // 子任務會被 cascade 一起刪除
          queryClient.setQueryData<Task[]>(queryKeys.tasks(projectId), (tasks) =>
            tasks?.filter((task) => task.id !== id && task.parent_id !== id),
          );
          void queryClient.invalidateQueries({ queryKey: queryKeys.projectProgress(workspaceId) });
        },
      )
      // ---------- 任務標籤（複合主鍵：task_id + label_id）----------
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "task_labels", filter: `workspace_id=eq.${workspaceId}` },
        (payload: RealtimePostgresChangesPayload<TaskLabelRecord>) => {
          const { task_id, label_id } = payload.new as TaskLabelRecord;
          queryClient.setQueryData<Task[]>(queryKeys.tasks(projectId), (tasks) =>
            tasks?.map((task) =>
              task.id === task_id && !task.labelIds.includes(label_id)
                ? { ...task, labelIds: [...task.labelIds, label_id] }
                : task,
            ),
          );
        },
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "task_labels" },
        (payload: RealtimePostgresChangesPayload<TaskLabelRecord>) => {
          const { task_id, label_id } = payload.old as Partial<TaskLabelRecord>;
          if (!task_id || !label_id) return;
          queryClient.setQueryData<Task[]>(queryKeys.tasks(projectId), (tasks) =>
            tasks?.map((task) =>
              task.id === task_id ? { ...task, labelIds: task.labelIds.filter((id) => id !== label_id) } : task,
            ),
          );
        },
      )
      // ---------- 看板欄位 ----------
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "task_statuses", filter: `project_id=eq.${projectId}` },
        (payload: RealtimePostgresChangesPayload<TaskStatus>) => {
          if (payload.eventType === "DELETE") return;
          const incoming = payload.new;
          queryClient.setQueryData<TaskStatus[]>(queryKeys.statuses(projectId), (statuses) => {
            if (!statuses) return statuses;
            const exists = statuses.some((status) => status.id === incoming.id);
            const next = exists
              ? statuses.map((status) => (status.id === incoming.id ? incoming : status))
              : [...statuses, incoming];
            return next.sort((a, b) => a.position - b.position);
          });
        },
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "task_statuses" },
        (payload: RealtimePostgresChangesPayload<TaskStatus>) => {
          const id = (payload.old as Partial<TaskStatus>).id;
          if (!id) return;
          queryClient.setQueryData<TaskStatus[]>(queryKeys.statuses(projectId), (statuses) =>
            statuses?.filter((status) => status.id !== id),
          );
        },
      )
      // ---------- 專案本身（改名、封存…）----------
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "projects", filter: `id=eq.${projectId}` },
        (payload: RealtimePostgresChangesPayload<Project>) => {
          queryClient.setQueryData(queryKeys.project(projectId), payload.new);
          void queryClient.invalidateQueries({ queryKey: queryKeys.projects(workspaceId) });
        },
      )
      // ---------- 留言 / 附件：只在有開啟的任務詳情時才會真的重抓 ----------
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "comments", filter: `workspace_id=eq.${workspaceId}` },
        (payload: RealtimePostgresChangesPayload<Tables<"comments">>) => {
          if (payload.eventType === "DELETE") return;
          invalidateTaskDetail(queryClient, "comments", payload.new.task_id);
          invalidateTaskDetail(queryClient, "activity", payload.new.task_id);
        },
      )
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "comments" }, () => {
        invalidateTaskDetail(queryClient, "comments");
      })
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "attachments", filter: `workspace_id=eq.${workspaceId}` },
        (payload: RealtimePostgresChangesPayload<Tables<"attachments">>) => {
          if (payload.eventType === "DELETE") return;
          invalidateTaskDetail(queryClient, "attachments", payload.new.task_id);
          invalidateTaskDetail(queryClient, "activity", payload.new.task_id);
        },
      )
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "attachments" }, () => {
        invalidateTaskDetail(queryClient, "attachments");
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          // 第一次連線資料剛抓過；重新連線時可能漏接事件，整批重抓
          if (hasConnected) refetchAll();
          hasConnected = true;
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.warn(`即時同步連線異常：${status}`);
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [projectId, workspaceId, queryClient]);
}
