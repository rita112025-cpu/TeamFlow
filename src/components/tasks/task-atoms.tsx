// =============================================================================
// 任務相關的小型顯示元件
// - PriorityIcon：優先級圖示（訊號格 / 緊急驚嘆號）
// - StatusIcon：看板欄位圖示，依 category 顯示不同進度圓圈
// - LabelChip：標籤小膠囊
// - DueDate：截止日（逾期紅字）
// - useStatusName：預設欄位名稱（Backlog、Todo…）依語系翻譯
// =============================================================================
"use client";

import { AlertOctagon, CalendarDays } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import type { Label, TaskStatus } from "@/hooks/queries/use-tasks";
import { isOverdue, parseDateOnly, type Priority } from "@/lib/tasks";
import { cn } from "@/lib/utils";

const PRIORITY_COLOR: Record<Priority, string> = {
  urgent: "text-priority-urgent",
  high: "text-priority-high",
  medium: "text-priority-medium",
  low: "text-priority-low",
  none: "text-muted-foreground/60",
};

const PRIORITY_BARS: Record<Priority, number> = { urgent: 3, high: 3, medium: 2, low: 1, none: 0 };

export function PriorityIcon({ priority, className }: { priority: Priority; className?: string }) {
  const t = useTranslations("tasks.priority");
  if (priority === "urgent") {
    return <AlertOctagon className={cn("h-3.5 w-3.5", PRIORITY_COLOR.urgent, className)} aria-label={t("urgent")} />;
  }
  const bars = PRIORITY_BARS[priority];
  return (
    <svg viewBox="0 0 16 16" className={cn("h-3.5 w-3.5", PRIORITY_COLOR[priority], className)} aria-label={t(priority)}>
      {[0, 1, 2].map((index) => (
        <rect
          key={index}
          x={2 + index * 4.5}
          y={10 - index * 3.5}
          width="3"
          height={4 + index * 3.5}
          rx="1"
          fill="currentColor"
          opacity={index < bars ? 1 : priority === "none" ? 0.35 : 0.2}
        />
      ))}
    </svg>
  );
}

export function StatusIcon({ status, className }: { status: Pick<TaskStatus, "category" | "color">; className?: string }) {
  const fill: Record<TaskStatus["category"], number> = { backlog: 0, todo: 0, in_progress: 0.5, done: 1, canceled: 1 };
  const ratio = fill[status.category];
  const radius = 4;
  const circumference = 2 * Math.PI * radius;
  return (
    <svg viewBox="0 0 16 16" className={cn("h-3.5 w-3.5 shrink-0", className)} style={{ color: status.color }} aria-hidden>
      <circle
        cx="8"
        cy="8"
        r="6.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeDasharray={status.category === "backlog" ? "2 2" : undefined}
      />
      {ratio > 0 && (
        <circle
          cx="8"
          cy="8"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={radius * 2}
          strokeDasharray={`${circumference * ratio} ${circumference}`}
          transform="rotate(-90 8 8)"
        />
      )}
    </svg>
  );
}

export function LabelChip({ label, className }: { label: Pick<Label, "name" | "color">; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex max-w-[10rem] items-center gap-1 rounded-full border px-1.5 py-px text-[11px] leading-4 text-muted-foreground",
        className,
      )}
    >
      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: label.color }} aria-hidden />
      <span className="truncate">{label.name}</span>
    </span>
  );
}

export function DueDate({
  dueDate,
  completedAt,
  className,
}: {
  dueDate: string;
  completedAt: string | null;
  className?: string;
}) {
  const format = useFormatter();
  const overdue = isOverdue({ due_date: dueDate, completed_at: completedAt });
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-xs",
        overdue ? "font-medium text-destructive" : "text-muted-foreground",
        className,
      )}
    >
      <CalendarDays className="h-3 w-3" aria-hidden />
      {format.dateTime(parseDateOnly(dueDate), { month: "short", day: "numeric" })}
    </span>
  );
}

/** 預設欄位（資料庫建立時是英文）依語系顯示；使用者自訂的名稱原樣顯示 */
const DEFAULT_STATUS_KEYS: Record<string, string> = {
  Backlog: "backlog",
  Todo: "todo",
  "In Progress": "inProgress",
  "In Review": "inReview",
  Done: "done",
};

export function useStatusName(): (status: Pick<TaskStatus, "name">) => string {
  const t = useTranslations("tasks.defaultStatus");
  return (status) => {
    const key = DEFAULT_STATUS_KEYS[status.name];
    return key ? t(key) : status.name;
  };
}
