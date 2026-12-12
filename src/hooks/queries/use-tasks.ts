// =============================================================================
// 任務、看板欄位、標籤的資料存取
// -----------------------------------------------------------------------------
// 設計重點：一個專案的所有任務（含子任務）只查一次，存在 queryKeys.tasks(projectId)。
// Board / List / Calendar / Timeline 四種視圖都從這份快取衍生，
// 所以在任何視圖改了任務，其他視圖立即同步；之後 Realtime 也只需更新這份快取。
//
// 寫入一律「樂觀更新」：先改快取讓畫面立即反應，失敗再還原並提示。
// =============================================================================
"use client";

import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";

import { useWorkspace } from "@/components/workspace/workspace-provider";
import { AppError, assertAffected, throwIfError } from "@/lib/app-error";
import { queryKeys } from "@/lib/query-keys";
import { createClient } from "@/lib/supabase/client";
import type { Tables, TablesUpdate } from "@/types/database";

export type TaskStatus = Tables<"task_statuses">;
export type Label = Tables<"labels">;

/** 任務列 + 標籤 id（task_labels 攤平成陣列） */
export type Task = Omit<Tables<"tasks">, "search_vector"> & { labelIds: string[] };

const TASK_COLUMNS =
  "id, workspace_id, project_id, status_id, parent_id, number, title, description, priority, assignee_id, start_date, due_date, position, completed_at, created_by, created_at, updated_at, task_labels(label_id)";

// -----------------------------------------------------------------------------
// 看板欄位
// -----------------------------------------------------------------------------
export function useStatuses(projectId: string) {
  return useQuery({
    queryKey: queryKeys.statuses(projectId),
    queryFn: async (): Promise<TaskStatus[]> => {
      const { data, error } = await createClient()
        .from("task_statuses")
        .select("*")
        .eq("project_id", projectId)
        .order("position", { ascending: true });
      throwIfError(error);
      return data ?? [];
    },
  });
}

export function useCreateStatus(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { name: string; color: string; category: TaskStatus["category"]; position: number }) => {
      const { error } = await createClient()
        .from("task_statuses")
        .insert({ project_id: projectId, ...input });
      throwIfError(error);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.statuses(projectId) }),
  });
}

export function useUpdateStatus(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: TablesUpdate<"task_statuses"> }) => {
      const { data, error } = await createClient().from("task_statuses").update(patch).eq("id", id).select("id");
      throwIfError(error);
      assertAffected(data);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.statuses(projectId) }),
  });
}

/** 刪除欄位：欄位內還有任務時，先把任務移到 moveToId 欄位 */
export function useDeleteStatus(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, moveToId }: { id: string; moveToId: string | null }) => {
      const supabase = createClient();
      if (moveToId) {
        const { error: moveError } = await supabase
          .from("tasks")
          .update({ status_id: moveToId })
          .eq("project_id", projectId)
          .eq("status_id", id);
        throwIfError(moveError);
      }
      const { data, error } = await supabase.from("task_statuses").delete().eq("id", id).select("id");
      throwIfError(error);
      assertAffected(data);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.statuses(projectId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.tasks(projectId) });
    },
  });
}

// -----------------------------------------------------------------------------
// 標籤（workspace 共用）
// -----------------------------------------------------------------------------
export function useLabels(workspaceId: string) {
  return useQuery({
    queryKey: queryKeys.labels(workspaceId),
    queryFn: async (): Promise<Label[]> => {
      const { data, error } = await createClient()
        .from("labels")
        .select("*")
        .eq("workspace_id", workspaceId)
        .order("name", { ascending: true });
      throwIfError(error);
      return data ?? [];
    },
  });
}

export function useCreateLabel(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { name: string; color: string }): Promise<Label> => {
      const { data, error } = await createClient()
        .from("labels")
        .insert({ workspace_id: workspaceId, ...input })
        .select("*")
        .single();
      throwIfError(error, "errors.labelExists");
      return data as Label;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.labels(workspaceId) }),
  });
}

// -----------------------------------------------------------------------------
// 任務
// -----------------------------------------------------------------------------
type TaskRow = Omit<Task, "labelIds"> & { task_labels: { label_id: string }[] };

function toTask({ task_labels, ...row }: TaskRow): Task {
  return { ...row, labelIds: task_labels.map((item) => item.label_id) };
}

export function useTasks(projectId: string) {
  return useQuery({
    queryKey: queryKeys.tasks(projectId),
    queryFn: async (): Promise<Task[]> => {
      const { data, error } = await createClient()
        .from("tasks")
        .select(TASK_COLUMNS)
        .eq("project_id", projectId)
        .order("position", { ascending: true });
      throwIfError(error);
      return ((data ?? []) as TaskRow[]).map(toTask);
    },
  });
}

/** 改快取中的單一任務；回傳舊快取供失敗時還原 */
function patchTaskCache(
  queryClient: QueryClient,
  projectId: string,
  taskId: string,
  patch: Partial<Task>,
): Task[] | undefined {
  const key = queryKeys.tasks(projectId);
  const previous = queryClient.getQueryData<Task[]>(key);
  queryClient.setQueryData<Task[]>(key, (tasks) =>
    tasks?.map((task) => (task.id === taskId ? { ...task, ...patch } : task)),
  );
  return previous;
}

/** 任務變更也會影響專案進度與活動紀錄 */
function invalidateTaskSide(queryClient: QueryClient, workspaceId: string, taskId?: string): void {
  void queryClient.invalidateQueries({ queryKey: queryKeys.projectProgress(workspaceId) });
  if (taskId) void queryClient.invalidateQueries({ queryKey: queryKeys.taskActivity(taskId) });
}

export interface CreateTaskInput {
  title: string;
  description?: string;
  status_id: string;
  parent_id?: string | null;
  assignee_id?: string | null;
  priority?: Task["priority"];
  due_date?: string | null;
  position: number;
}

export function useCreateTask(projectId: string) {
  const queryClient = useQueryClient();
  const { workspace } = useWorkspace();
  return useMutation({
    mutationFn: async (input: CreateTaskInput): Promise<Task> => {
      const { data, error } = await createClient()
        .from("tasks")
        .insert({ project_id: projectId, ...input })
        .select(TASK_COLUMNS)
        .single();
      throwIfError(error);
      return toTask(data as TaskRow);
    },
    onSuccess: (task) => {
      queryClient.setQueryData<Task[]>(queryKeys.tasks(projectId), (tasks) => [...(tasks ?? []), task]);
      invalidateTaskSide(queryClient, workspace.id);
    },
  });
}

export type TaskPatch = Pick<
  TablesUpdate<"tasks">,
  "title" | "description" | "status_id" | "priority" | "assignee_id" | "start_date" | "due_date" | "position"
>;

export function useUpdateTask(projectId: string) {
  const queryClient = useQueryClient();
  const { workspace } = useWorkspace();
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: TaskPatch }): Promise<Task> => {
      const { data, error } = await createClient().from("tasks").update(patch).eq("id", id).select(TASK_COLUMNS);
      throwIfError(error);
      return toTask(assertAffected(data as TaskRow[] | null)[0] as TaskRow);
    },
    onMutate: async ({ id, patch }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.tasks(projectId) });
      return { previous: patchTaskCache(queryClient, projectId, id, patch as Partial<Task>) };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) queryClient.setQueryData(queryKeys.tasks(projectId), context.previous);
    },
    onSuccess: (task) => {
      // 用伺服器回傳值覆蓋（completed_at 等由 trigger 決定的欄位）
      patchTaskCache(queryClient, projectId, task.id, task);
      invalidateTaskSide(queryClient, workspace.id, task.id);
    },
  });
}

/**
 * 一次更新多筆任務（看板整欄重新編號用）
 * - 先樂觀更新畫面
 * - 各筆平行送出；只要有一筆失敗就拋錯（呼叫端只會收到一次錯誤）
 * - 不論成功失敗都重新抓取，部分成功時畫面也會回到資料庫的真實狀態
 */
export function useUpdateTasks(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (updates: { id: string; patch: TaskPatch }[]): Promise<void> => {
      const supabase = createClient();
      const results = await Promise.allSettled(
        updates.map(async ({ id, patch }) => {
          const { data, error } = await supabase.from("tasks").update(patch).eq("id", id).select("id");
          throwIfError(error);
          assertAffected(data);
        }),
      );
      const failed = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
      if (failed) throw failed.reason;
    },
    onMutate: async (updates) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.tasks(projectId) });
      for (const { id, patch } of updates) patchTaskCache(queryClient, projectId, id, patch as Partial<Task>);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.tasks(projectId) }),
  });
}

export function useDeleteTask(projectId: string) {
  const queryClient = useQueryClient();
  const { workspace } = useWorkspace();
  return useMutation({
    mutationFn: async (id: string): Promise<void> => {
      const { data, error } = await createClient().from("tasks").delete().eq("id", id).select("id");
      throwIfError(error);
      assertAffected(data);
    },
    onSuccess: (_data, id) => {
      // 子任務會被 cascade 一起刪除
      queryClient.setQueryData<Task[]>(queryKeys.tasks(projectId), (tasks) =>
        tasks?.filter((task) => task.id !== id && task.parent_id !== id),
      );
      invalidateTaskSide(queryClient, workspace.id);
    },
  });
}

/** 貼上 / 撕下標籤 */
export function useToggleTaskLabel(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ taskId, labelId, add }: { taskId: string; labelId: string; add: boolean }) => {
      const supabase = createClient();
      if (add) {
        const { error } = await supabase.from("task_labels").insert({ task_id: taskId, label_id: labelId });
        throwIfError(error);
      } else {
        const { data, error } = await supabase
          .from("task_labels")
          .delete()
          .eq("task_id", taskId)
          .eq("label_id", labelId)
          .select("task_id");
        throwIfError(error);
        assertAffected(data);
      }
    },
    onMutate: async ({ taskId, labelId, add }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.tasks(projectId) });
      const task = queryClient.getQueryData<Task[]>(queryKeys.tasks(projectId))?.find((item) => item.id === taskId);
      if (!task) throw new AppError("errors.unknown");
      const labelIds = add ? [...task.labelIds, labelId] : task.labelIds.filter((id) => id !== labelId);
      return { previous: patchTaskCache(queryClient, projectId, taskId, { labelIds }) };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) queryClient.setQueryData(queryKeys.tasks(projectId), context.previous);
    },
  });
}
