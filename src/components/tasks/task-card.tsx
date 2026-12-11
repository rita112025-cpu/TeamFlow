// =============================================================================
// TaskCard：看板上的任務卡片
// 顯示：任務編號、標題、優先級、標籤、截止日、子任務進度、指派人
// 卡片只負責外觀；點擊 / Enter 開啟詳情、Space 鍵盤拖拉等互動由外層（BoardView 的 SortableTaskCard）處理，
// 避免「按 Enter 同時開啟詳情又開始拖拉」的衝突。
// =============================================================================
"use client";

import { forwardRef } from "react";
import { ListChecks } from "lucide-react";
import { useTranslations } from "next-intl";

import { UserAvatar } from "@/components/shared/user-avatar";
import type { Task } from "@/hooks/queries/use-tasks";
import { taskKey } from "@/lib/tasks";
import { cn } from "@/lib/utils";

import { useProjectContext } from "./project-context";
import { DueDate, LabelChip, PriorityIcon } from "./task-atoms";
import type { SubtaskProgress } from "./use-visible-tasks";

interface TaskCardProps extends React.HTMLAttributes<HTMLDivElement> {
  task: Task;
  subtasks?: SubtaskProgress;
  /** 拖拉中的原位置（半透明佔位） */
  placeholder?: boolean;
  /** DragOverlay 中跟著滑鼠的那張 */
  overlay?: boolean;
}

export const TaskCard = forwardRef<HTMLDivElement, TaskCardProps>(
  ({ task, subtasks, placeholder, overlay, className, ...props }, ref) => {
    const t = useTranslations("tasks");
    const { project, labelById, memberById } = useProjectContext();
    const assignee = task.assignee_id ? memberById.get(task.assignee_id) : undefined;
    const labels = task.labelIds.flatMap((id) => labelById.get(id) ?? []);

    return (
      <div
        ref={ref}
        className={cn(
          "group cursor-pointer rounded-md border bg-card p-3 text-left shadow-sm transition-[border-color,box-shadow]",
          "hover:border-muted-foreground/30 hover:shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
          placeholder && "opacity-40",
          overlay && "rotate-[1.5deg] cursor-grabbing shadow-lg ring-1 ring-primary/30",
          className,
        )}
        {...props}
      >
        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <PriorityIcon priority={task.priority} />
          <span className="font-mono">{taskKey(project.key, task.number)}</span>
        </div>
        <p className={cn("mt-1 line-clamp-3 text-sm leading-snug", task.completed_at && "text-muted-foreground line-through")}>
          {task.title}
        </p>

        {labels.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {labels.slice(0, 3).map((label) => (
              <LabelChip key={label.id} label={label} />
            ))}
            {labels.length > 3 && <span className="text-[11px] text-muted-foreground">+{labels.length - 3}</span>}
          </div>
        )}

        {(task.due_date || subtasks || assignee) && (
          <div className="mt-2.5 flex items-center gap-2">
            {task.due_date && <DueDate dueDate={task.due_date} completedAt={task.completed_at} />}
            {subtasks && (
              <span
                className="inline-flex items-center gap-1 text-xs text-muted-foreground"
                aria-label={t("subtaskProgress", { completed: subtasks.completed, total: subtasks.total })}
              >
                <ListChecks className="h-3 w-3" aria-hidden />
                {subtasks.completed}/{subtasks.total}
              </span>
            )}
            {assignee && (
              <UserAvatar
                name={assignee.profile?.full_name ?? assignee.profile?.email}
                avatarUrl={assignee.profile?.avatar_url}
                className="ml-auto h-5 w-5 text-[9px]"
              />
            )}
          </div>
        )}
      </div>
    );
  },
);
TaskCard.displayName = "TaskCard";
