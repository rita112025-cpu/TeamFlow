// =============================================================================
// useVisibleTasks：套用篩選 / 排序後要顯示的任務
// -----------------------------------------------------------------------------
// - 視圖只顯示「頂層任務」，子任務以進度（2/5）顯示在父任務上，在詳情面板中管理
// - 四種視圖都用這個 hook，因此篩選結果一致
// =============================================================================
"use client";

import { useMemo } from "react";

import type { Task } from "@/hooks/queries/use-tasks";
import { filterTasks, groupSubtasks, sortTasks } from "@/lib/tasks";
import { useTaskFilters } from "@/stores/task-filter-store";

import { useProjectContext } from "./project-context";

export interface SubtaskProgress {
  total: number;
  completed: number;
}

export function useVisibleTasks(options: { forceManualSort?: boolean } = {}) {
  const { project, tasks } = useProjectContext();
  const { filters } = useTaskFilters(project.id);

  return useMemo(() => {
    const topLevel = tasks.filter((task) => !task.parent_id);
    const filtered = filterTasks(topLevel, filters, project.key);
    const sorted = options.forceManualSort
      ? sortTasks(filtered, "manual", false)
      : sortTasks(filtered, filters.sort, filters.sortDesc);

    const subtaskProgress = new Map<string, SubtaskProgress>();
    for (const [parentId, children] of groupSubtasks(tasks)) {
      subtaskProgress.set(parentId, {
        total: children.length,
        completed: children.filter((child: Task) => child.completed_at).length,
      });
    }

    return { visibleTasks: sorted, subtaskProgress, totalTopLevel: topLevel.length };
  }, [tasks, filters, project.key, options.forceManualSort]);
}
