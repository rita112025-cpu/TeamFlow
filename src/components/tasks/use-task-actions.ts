// =============================================================================
// useTaskActions：任務常用操作的封裝（統一錯誤提示）
// - update：改任意欄位
// - changeStatus：換欄位時排到該欄最後
// - toggleComplete：勾選完成 / 取消完成（移到 done 或 todo 類別的欄位）
// - toggleLabel：貼 / 撕標籤
// - updateMany：一次更新多筆（整欄重新編號）
// =============================================================================
"use client";

import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { useToggleTaskLabel, useUpdateTask, useUpdateTasks, type Task, type TaskPatch } from "@/hooks/queries/use-tasks";
import { toErrorKey } from "@/lib/app-error";
import { positionBetween } from "@/lib/utils";

import { useProjectContext } from "./project-context";

export function useTaskActions() {
  const t = useTranslations();
  const { project, tasks, doneStatus, openStatus } = useProjectContext();
  const updateTask = useUpdateTask(project.id);
  const updateTasks = useUpdateTasks(project.id);
  const toggleTaskLabel = useToggleTaskLabel(project.id);
  const onError = (error: unknown) => toast.error(t(toErrorKey(error)));

  function update(task: Task, patch: TaskPatch): void {
    updateTask.mutate({ id: task.id, patch }, { onError });
  }

  function updateMany(updates: { id: string; patch: TaskPatch }[]): void {
    if (updates.length) updateTasks.mutate(updates, { onError });
  }

  /** 換欄位：排在目標欄位最後一張 */
  function changeStatus(task: Task, statusId: string): void {
    const lastPosition = tasks
      .filter((item) => item.status_id === statusId && item.parent_id === task.parent_id && item.id !== task.id)
      .reduce<number | null>((max, item) => (max === null || item.position > max ? item.position : max), null);
    update(task, { status_id: statusId, position: positionBetween(lastPosition, null) });
  }

  function toggleComplete(task: Task): void {
    const target = task.completed_at ? openStatus : doneStatus;
    if (!target) {
      toast.error(t("tasks.noDoneColumn"));
      return;
    }
    changeStatus(task, target.id);
  }

  function toggleLabel(task: Task, labelId: string, add: boolean): void {
    toggleTaskLabel.mutate({ taskId: task.id, labelId, add }, { onError });
  }

  return { update, updateMany, changeStatus, toggleComplete, toggleLabel };
}
