// =============================================================================
// 任務篩選 / 排序狀態（Zustand）
// -----------------------------------------------------------------------------
// 每個專案各自保存一組條件（切換專案再回來時條件還在），四種視圖共用。
// 存在 localStorage；skipHydration 的理由同 ui-store（由專案頁掛載後 rehydrate）。
// =============================================================================
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import type { Enums } from "@/types/database";

export type TaskSortKey = "manual" | "priority" | "due_date" | "created_at" | "updated_at" | "title";
export type DueFilter = "any" | "overdue" | "this_week" | "no_date";

/** 指派人篩選中代表「未指派」的值 */
export const UNASSIGNED = "__unassigned__";

export interface TaskFilters {
  search: string;
  assigneeIds: string[];
  priorities: Enums<"task_priority">[];
  labelIds: string[];
  due: DueFilter;
  showCompleted: boolean;
  sort: TaskSortKey;
  sortDesc: boolean;
}

export const DEFAULT_FILTERS: TaskFilters = {
  search: "",
  assigneeIds: [],
  priorities: [],
  labelIds: [],
  due: "any",
  showCompleted: true,
  sort: "manual",
  sortDesc: false,
};

interface TaskFilterState {
  byProject: Record<string, TaskFilters>;
  setFilters: (projectId: string, patch: Partial<TaskFilters>) => void;
  resetFilters: (projectId: string) => void;
}

export const useTaskFilterStore = create<TaskFilterState>()(
  persist(
    (set) => ({
      byProject: {},
      setFilters: (projectId, patch) =>
        set((state) => ({
          byProject: {
            ...state.byProject,
            [projectId]: { ...DEFAULT_FILTERS, ...state.byProject[projectId], ...patch },
          },
        })),
      resetFilters: (projectId) =>
        set((state) => ({
          // 排序方式保留，只清除篩選條件
          byProject: {
            ...state.byProject,
            [projectId]: {
              ...DEFAULT_FILTERS,
              sort: state.byProject[projectId]?.sort ?? DEFAULT_FILTERS.sort,
              sortDesc: state.byProject[projectId]?.sortDesc ?? DEFAULT_FILTERS.sortDesc,
            },
          },
        })),
    }),
    {
      name: "teamflow-task-filters",
      storage: createJSONStorage(() => localStorage),
      // 搜尋字串不保存（重新整理後清空比較符合預期）
      partialize: (state) => ({
        byProject: Object.fromEntries(
          Object.entries(state.byProject).map(([id, filters]) => [id, { ...filters, search: "" }]),
        ),
      }),
      skipHydration: true,
    },
  ),
);

/** 取得某專案的篩選條件與修改函式 */
export function useTaskFilters(projectId: string) {
  const filters = useTaskFilterStore((state) => state.byProject[projectId]) ?? DEFAULT_FILTERS;
  const setFilters = useTaskFilterStore((state) => state.setFilters);
  const resetFilters = useTaskFilterStore((state) => state.resetFilters);
  return {
    filters,
    setFilters: (patch: Partial<TaskFilters>) => setFilters(projectId, patch),
    resetFilters: () => resetFilters(projectId),
  };
}

/** 是否有任何篩選條件（不含排序） */
export function hasActiveFilters(filters: TaskFilters): boolean {
  return (
    filters.search.trim() !== "" ||
    filters.assigneeIds.length > 0 ||
    filters.priorities.length > 0 ||
    filters.labelIds.length > 0 ||
    filters.due !== "any" ||
    !filters.showCompleted
  );
}
