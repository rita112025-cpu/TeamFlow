// =============================================================================
// 任務共用邏輯（純函式，方便各視圖重用）
// - 篩選、排序
// - 日期字串（DB 的 date 欄位是 "YYYY-MM-DD"）與 Date 互轉
// - 任務編號顯示（TF-42）
// =============================================================================
import { endOfWeek, format, isBefore, parseISO, startOfDay, startOfWeek } from "date-fns";

import type { Task } from "@/hooks/queries/use-tasks";
import { UNASSIGNED, type TaskFilters } from "@/stores/task-filter-store";
import type { Enums } from "@/types/database";

export type Priority = Enums<"task_priority">;

/** 由高到低 */
export const PRIORITIES: Priority[] = ["urgent", "high", "medium", "low", "none"];

const PRIORITY_RANK: Record<Priority, number> = { urgent: 4, high: 3, medium: 2, low: 1, none: 0 };

/** 任務編號，例如 TF-42 */
export function taskKey(projectKey: string, number: number): string {
  return `${projectKey}-${number}`;
}

/** "YYYY-MM-DD" → 當地時間的 Date（避免 new Date("2026-01-01") 被當成 UTC 而差一天） */
export function parseDateOnly(value: string): Date {
  return parseISO(value);
}

/** Date → "YYYY-MM-DD" */
export function toDateOnly(date: Date): string {
  return format(date, "yyyy-MM-dd");
}

export function isOverdue(task: Pick<Task, "due_date" | "completed_at">, now = new Date()): boolean {
  return !!task.due_date && !task.completed_at && isBefore(parseDateOnly(task.due_date), startOfDay(now));
}

/** 依篩選條件過濾任務（只處理傳入的清單，呼叫端決定是否包含子任務） */
export function filterTasks(tasks: Task[], filters: TaskFilters, projectKey: string): Task[] {
  const keyword = filters.search.trim().toLowerCase();
  const now = new Date();
  const weekStart = startOfWeek(now, { weekStartsOn: 1 });
  const weekEnd = endOfWeek(now, { weekStartsOn: 1 });

  return tasks.filter((task) => {
    if (!filters.showCompleted && task.completed_at) return false;

    if (keyword) {
      const haystack = `${taskKey(projectKey, task.number)} ${task.title} ${task.description}`.toLowerCase();
      if (!haystack.includes(keyword)) return false;
    }

    if (filters.assigneeIds.length) {
      const id = task.assignee_id ?? UNASSIGNED;
      if (!filters.assigneeIds.includes(id)) return false;
    }

    if (filters.priorities.length && !filters.priorities.includes(task.priority)) return false;

    if (filters.labelIds.length && !filters.labelIds.some((id) => task.labelIds.includes(id))) return false;

    switch (filters.due) {
      case "overdue":
        return isOverdue(task, now);
      case "this_week": {
        if (!task.due_date) return false;
        const due = parseDateOnly(task.due_date);
        return due >= weekStart && due <= weekEnd;
      }
      case "no_date":
        return !task.due_date;
      default:
        return true;
    }
  });
}

/** 依排序條件排序（回傳新陣列）；沒有值的（例如無截止日）一律排最後 */
export function sortTasks(tasks: Task[], sort: TaskFilters["sort"], desc: boolean): Task[] {
  const direction = desc ? -1 : 1;
  const compare = (a: Task, b: Task): number => {
    switch (sort) {
      case "priority":
        return (PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority]) * direction;
      case "due_date":
        if (!a.due_date || !b.due_date) return a.due_date ? -1 : b.due_date ? 1 : 0;
        return a.due_date.localeCompare(b.due_date) * direction;
      case "created_at":
        return a.created_at.localeCompare(b.created_at) * direction;
      case "updated_at":
        return a.updated_at.localeCompare(b.updated_at) * direction;
      case "title":
        return a.title.localeCompare(b.title) * direction;
      default:
        return (a.position - b.position) * direction;
    }
  };
  // 次要排序用 position，讓結果穩定
  return [...tasks].sort((a, b) => compare(a, b) || a.position - b.position);
}

/** 依父任務分組子任務：parentId → 子任務陣列 */
export function groupSubtasks(tasks: Task[]): Map<string, Task[]> {
  const map = new Map<string, Task[]>();
  for (const task of tasks) {
    if (!task.parent_id) continue;
    const list = map.get(task.parent_id) ?? [];
    list.push(task);
    map.set(task.parent_id, list);
  }
  return map;
}

/** 相鄰兩筆 position 差距小於此值時整欄重新編號（浮點數精度約剩 50 次對半） */
const MIN_POSITION_GAP = 1e-6;
/** 重新編號時的間距 */
const POSITION_STEP = 1000;

export interface PositionedItem {
  id: string;
  position: number;
}

export type DropPlacement =
  | { kind: "single"; position: number }
  | { kind: "rebalance"; positions: PositionedItem[] };

/**
 * 計算看板拖拉後的位置
 * -----------------------------------------------------------------------------
 * column：目標欄位「完整」的任務清單（含被篩選隱藏的，依 position 排序，不含被拖的任務）
 * visibleBefore / visibleAfter：畫面上放下位置的前後卡片 id（篩選時只看得到部分卡片）
 *
 * - 以畫面上看到的鄰居為準：緊接在 visibleBefore 之後；沒有前一張時緊接在 visibleAfter 之前，
 *   這樣取消篩選後，順序和拖拉時看到的一致
 * - 兩個鄰居差距太小時回傳整欄重新編號的結果（呼叫端只需更新 position 有變的任務）
 */
export function computeDropPlacement(
  column: PositionedItem[],
  activeId: string,
  visibleBefore: string | null,
  visibleAfter: string | null,
): DropPlacement {
  let insertIndex: number;
  const beforeIndex = visibleBefore ? column.findIndex((item) => item.id === visibleBefore) : -1;
  if (beforeIndex >= 0) {
    insertIndex = beforeIndex + 1;
  } else {
    const afterIndex = visibleAfter ? column.findIndex((item) => item.id === visibleAfter) : -1;
    insertIndex = afterIndex >= 0 ? afterIndex : visibleBefore ? column.length : 0;
  }

  const prev = column[insertIndex - 1]?.position ?? null;
  const next = column[insertIndex]?.position ?? null;
  if (prev === null || next === null || next - prev > MIN_POSITION_GAP) {
    const position =
      prev === null && next === null
        ? POSITION_STEP
        : prev === null
          ? (next as number) - POSITION_STEP
          : next === null
            ? prev + POSITION_STEP
            : (prev + next) / 2;
    return { kind: "single", position };
  }

  const ids = column.map((item) => item.id);
  ids.splice(insertIndex, 0, activeId);
  return { kind: "rebalance", positions: ids.map((id, index) => ({ id, position: (index + 1) * POSITION_STEP })) };
}
