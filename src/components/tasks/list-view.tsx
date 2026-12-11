// =============================================================================
// ListView：列表視圖
// -----------------------------------------------------------------------------
// - 依看板欄位分組（可收合），組內依工具列的排序條件排序
// - 每列可直接改狀態、優先級、截止日、指派人（Member 以上）
// - 點標題開啟任務詳情
// - 手機版隱藏標籤與截止日欄，只保留最重要的資訊
// =============================================================================
"use client";

import { useState } from "react";
import { CalendarDays, ChevronRight, ListChecks, Plus, UserCircle2 } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { UserAvatar } from "@/components/shared/user-avatar";
import { Button } from "@/components/ui/button";
import type { Task, TaskStatus } from "@/hooks/queries/use-tasks";
import { isOverdue, parseDateOnly, taskKey } from "@/lib/tasks";
import { cn } from "@/lib/utils";

import type { CreateTaskDefaults } from "./create-task-dialog";
import { useProjectContext } from "./project-context";
import { LabelChip, PriorityIcon, StatusIcon, useStatusName } from "./task-atoms";
import { AssigneePicker, DatePicker, PriorityPicker, StatusPicker } from "./task-pickers";
import { useTaskActions } from "./use-task-actions";
import { useVisibleTasks, type SubtaskProgress } from "./use-visible-tasks";
import { ViewEmptyState } from "./view-empty-state";

export function ListView({ onCreate }: { onCreate: (defaults?: CreateTaskDefaults) => void }) {
  const { statuses } = useProjectContext();
  const { visibleTasks, subtaskProgress, totalTopLevel } = useVisibleTasks();
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  if (visibleTasks.length === 0) {
    return <ViewEmptyState totalTopLevel={totalTopLevel} onCreate={() => onCreate()} />;
  }

  function toggle(statusId: string): void {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(statusId)) next.delete(statusId);
      else next.add(statusId);
      return next;
    });
  }

  return (
    <div className="overflow-hidden rounded-lg border">
      {statuses.map((status) => {
        const rows = visibleTasks.filter((task) => task.status_id === status.id);
        if (rows.length === 0) return null;
        return (
          <ListGroup
            key={status.id}
            status={status}
            rows={rows}
            subtaskProgress={subtaskProgress}
            collapsed={collapsed.has(status.id)}
            onToggle={() => toggle(status.id)}
            onCreate={onCreate}
          />
        );
      })}
    </div>
  );
}

interface ListGroupProps {
  status: TaskStatus;
  rows: Task[];
  subtaskProgress: Map<string, SubtaskProgress>;
  collapsed: boolean;
  onToggle: () => void;
  onCreate: (defaults?: CreateTaskDefaults) => void;
}

function ListGroup({ status, rows, subtaskProgress, collapsed, onToggle, onCreate }: ListGroupProps) {
  const t = useTranslations("board");
  const statusName = useStatusName();
  const { canEdit } = useProjectContext();

  return (
    <section aria-label={statusName(status)} className="border-b last:border-b-0">
      <div className="flex items-center gap-2 bg-muted/40 px-3 py-1.5">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={!collapsed}
          className="flex flex-1 items-center gap-2 rounded text-left text-sm font-medium transition-colors hover:text-foreground"
        >
          <ChevronRight className={cn("h-3.5 w-3.5 text-muted-foreground transition-transform", !collapsed && "rotate-90")} />
          <StatusIcon status={status} />
          {statusName(status)}
          <span className="text-xs font-normal text-muted-foreground">{rows.length}</span>
        </button>
        {canEdit && (
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={() => onCreate({ statusId: status.id })}
            aria-label={t("addTaskTo", { column: statusName(status) })}
          >
            <Plus />
          </Button>
        )}
      </div>
      {!collapsed && (
        <ul className="divide-y">
          {rows.map((task) => (
            <ListRow key={task.id} task={task} subtasks={subtaskProgress.get(task.id)} />
          ))}
        </ul>
      )}
    </section>
  );
}

function ListRow({ task, subtasks }: { task: Task; subtasks?: SubtaskProgress }) {
  const t = useTranslations("tasks");
  const format = useFormatter();
  const { project, statusById, labelById, memberById, canEdit, openTask } = useProjectContext();
  const { update, changeStatus } = useTaskActions();
  const status = statusById.get(task.status_id);
  const assignee = task.assignee_id ? memberById.get(task.assignee_id) : undefined;
  const labels = task.labelIds.flatMap((id) => labelById.get(id) ?? []);
  const iconButton = "flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-accent disabled:pointer-events-none";

  return (
    <li className="group flex items-center gap-2 px-3 py-1.5 transition-colors hover:bg-accent/40">
      <PriorityPicker value={task.priority} onChange={(priority) => update(task, { priority })} disabled={!canEdit}>
        <button type="button" className={iconButton} aria-label={t(`priority.${task.priority}`)}>
          <PriorityIcon priority={task.priority} />
        </button>
      </PriorityPicker>

      <span className="hidden w-16 shrink-0 font-mono text-xs text-muted-foreground sm:block">
        {taskKey(project.key, task.number)}
      </span>

      {status && (
        <StatusPicker value={task.status_id} onChange={(statusId) => changeStatus(task, statusId)} disabled={!canEdit}>
          <button type="button" className={iconButton} aria-label={t("fields.status")}>
            <StatusIcon status={status} />
          </button>
        </StatusPicker>
      )}

      <button
        type="button"
        onClick={() => openTask(task.id)}
        className={cn(
          "min-w-0 flex-1 truncate rounded py-1 text-left text-sm hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
          task.completed_at && "text-muted-foreground line-through",
        )}
      >
        {task.title}
      </button>

      {subtasks && (
        <span className="hidden items-center gap-1 text-xs text-muted-foreground sm:inline-flex">
          <ListChecks className="h-3 w-3" aria-hidden />
          {subtasks.completed}/{subtasks.total}
        </span>
      )}

      <div className="hidden max-w-[12rem] gap-1 overflow-hidden md:flex">
        {labels.slice(0, 2).map((label) => (
          <LabelChip key={label.id} label={label} />
        ))}
      </div>

      <DatePicker value={task.due_date} onChange={(due_date) => update(task, { due_date })} fromDate={task.start_date} disabled={!canEdit}>
        <button
          type="button"
          className={cn(
            "hidden h-7 shrink-0 items-center gap-1 rounded-md px-1.5 text-xs transition-colors hover:bg-accent sm:inline-flex",
            isOverdue(task) ? "font-medium text-destructive" : "text-muted-foreground",
            !task.due_date && "opacity-0 group-hover:opacity-100 focus-visible:opacity-100",
          )}
          aria-label={t("fields.dueDate")}
        >
          <CalendarDays className="h-3 w-3" />
          {task.due_date ? format.dateTime(parseDateOnly(task.due_date), { month: "short", day: "numeric" }) : t("fields.dueDate")}
        </button>
      </DatePicker>

      <AssigneePicker value={task.assignee_id} onChange={(assignee_id) => update(task, { assignee_id })} disabled={!canEdit}>
        <button type="button" className={iconButton} aria-label={t("fields.assignee")}>
          {assignee ? (
            <UserAvatar
              name={assignee.profile?.full_name ?? assignee.profile?.email}
              avatarUrl={assignee.profile?.avatar_url}
              className="h-5 w-5 text-[9px]"
            />
          ) : (
            <UserCircle2 className="h-4 w-4 text-muted-foreground/60" />
          )}
        </button>
      </AssigneePicker>
    </li>
  );
}
