// =============================================================================
// TaskSubtasks：子任務清單（只有一層，DB trigger 也會強制）
// - 勾選 = 移到 done 類別欄位；取消勾選 = 移回 todo 類別欄位
// - 點標題開啟子任務的詳情
// - 底部輸入框按 Enter 直接新增
// =============================================================================
"use client";

import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { useCreateTask, type Task } from "@/hooks/queries/use-tasks";
import { toErrorKey } from "@/lib/app-error";
import { taskKey } from "@/lib/tasks";
import { cn, positionBetween } from "@/lib/utils";

import { useProjectContext } from "../project-context";
import { useTaskActions } from "../use-task-actions";

export function TaskSubtasks({ task, canEdit }: { task: Task; canEdit: boolean }) {
  const t = useTranslations();
  const { project, tasks, openStatus, openTask } = useProjectContext();
  const { toggleComplete } = useTaskActions();
  const createTask = useCreateTask(project.id);
  const [title, setTitle] = useState("");

  const subtasks = useMemo(
    () => tasks.filter((item) => item.parent_id === task.id).sort((a, b) => a.position - b.position),
    [tasks, task.id],
  );
  const completed = subtasks.filter((item) => item.completed_at).length;

  function add(): void {
    const trimmed = title.trim();
    if (!trimmed || !openStatus) return;
    createTask.mutate(
      {
        title: trimmed.slice(0, 300),
        status_id: openStatus.id,
        parent_id: task.id,
        position: positionBetween(subtasks.at(-1)?.position ?? null, null),
      },
      {
        onSuccess: () => setTitle(""),
        onError: (error) => toast.error(t(toErrorKey(error))),
      },
    );
  }

  return (
    <section aria-labelledby="subtasks-heading">
      <div className="mb-2 flex items-center gap-2">
        <h3 id="subtasks-heading" className="text-sm font-medium">
          {t("tasks.subtasks")}
        </h3>
        {subtasks.length > 0 && (
          <span className="text-xs text-muted-foreground">
            {completed}/{subtasks.length}
          </span>
        )}
      </div>

      {subtasks.length > 0 && (
        <>
          <div className="mb-2 h-1 overflow-hidden rounded-full bg-muted" aria-hidden>
            <div className="h-full rounded-full bg-success transition-all" style={{ width: `${(completed / subtasks.length) * 100}%` }} />
          </div>
          <ul className="mb-2 grid gap-0.5">
            {subtasks.map((subtask) => (
              <li key={subtask.id} className="group flex items-center gap-2 rounded-md px-1 py-1 hover:bg-accent/50">
                <Checkbox
                  checked={!!subtask.completed_at}
                  onCheckedChange={() => toggleComplete(subtask)}
                  disabled={!canEdit}
                  aria-label={t("tasks.toggleComplete", { title: subtask.title })}
                />
                <button
                  type="button"
                  onClick={() => openTask(subtask.id)}
                  className={cn(
                    "min-w-0 flex-1 truncate text-left text-sm hover:underline",
                    subtask.completed_at && "text-muted-foreground line-through",
                  )}
                >
                  {subtask.title}
                </button>
                <span className="font-mono text-[11px] text-muted-foreground">{taskKey(project.key, subtask.number)}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      {canEdit && (
        <div className="relative">
          <Plus className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={title}
            disabled={createTask.isPending}
            onChange={(event) => setTitle(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                add();
              }
            }}
            placeholder={t("tasks.addSubtask")}
            aria-label={t("tasks.addSubtask")}
            className="h-8 pl-8"
          />
        </div>
      )}
    </section>
  );
}
