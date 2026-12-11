// =============================================================================
// CreateTaskDialog：建立任務
// 可帶入預設值（看板欄位、截止日），供「新增任務」按鈕、行事曆點日期等入口共用。
// 建立後可勾選「繼續新增」連續建立多筆。
// =============================================================================
"use client";

import { useEffect, useState } from "react";
import { CalendarDays, UserCircle2 } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { toast } from "sonner";

import { UserAvatar } from "@/components/shared/user-avatar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useCreateTask } from "@/hooks/queries/use-tasks";
import { toErrorKey } from "@/lib/app-error";
import { parseDateOnly, type Priority } from "@/lib/tasks";
import { positionBetween } from "@/lib/utils";

import { useProjectContext } from "./project-context";
import { PriorityIcon, StatusIcon, useStatusName } from "./task-atoms";
import { AssigneePicker, DatePicker, PriorityPicker, StatusPicker } from "./task-pickers";

export interface CreateTaskDefaults {
  statusId?: string;
  dueDate?: string | null;
}

interface CreateTaskDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaults?: CreateTaskDefaults;
}

export function CreateTaskDialog({ open, onOpenChange, defaults }: CreateTaskDialogProps) {
  const t = useTranslations();
  const format = useFormatter();
  const statusName = useStatusName();
  const { project, statuses, tasks, statusById, memberById, openStatus } = useProjectContext();
  const createTask = useCreateTask(project.id);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [statusId, setStatusId] = useState("");
  const [priority, setPriority] = useState<Priority>("none");
  const [assigneeId, setAssigneeId] = useState<string | null>(null);
  const [dueDate, setDueDate] = useState<string | null>(null);
  const [keepOpen, setKeepOpen] = useState(false);
  const [titleError, setTitleError] = useState(false);

  // 每次開啟時套用預設值
  useEffect(() => {
    if (!open) return;
    setTitle("");
    setDescription("");
    setStatusId(defaults?.statusId ?? openStatus?.id ?? statuses[0]?.id ?? "");
    setPriority("none");
    setAssigneeId(null);
    setDueDate(defaults?.dueDate ?? null);
    setTitleError(false);
  }, [open, defaults, openStatus, statuses]);

  const status = statusById.get(statusId);
  const assignee = assigneeId ? memberById.get(assigneeId) : undefined;

  function handleSubmit(event: React.FormEvent): void {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed || trimmed.length > 300) {
      setTitleError(true);
      return;
    }
    const lastPosition = tasks
      .filter((task) => task.status_id === statusId && !task.parent_id)
      .reduce<number | null>((max, task) => (max === null || task.position > max ? task.position : max), null);

    createTask.mutate(
      {
        title: trimmed,
        status_id: statusId,
        priority,
        assignee_id: assigneeId,
        due_date: dueDate,
        description: description.trim(),
        position: positionBetween(lastPosition, null),
      },
      {
        onSuccess: (task) => {
          toast.success(t("tasks.created", { key: `${project.key}-${task.number}` }));
          if (keepOpen) {
            setTitle("");
            setDescription("");
          } else {
            onOpenChange(false);
          }
        },
        onError: (error) => toast.error(t(toErrorKey(error))),
      },
    );
  }

  const chipClass = "h-8 gap-1.5 px-2.5 text-xs font-normal";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <form onSubmit={handleSubmit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{t("tasks.createTitle", { project: project.name })}</DialogTitle>
            <DialogDescription className="sr-only">{t("tasks.createDescription")}</DialogDescription>
          </DialogHeader>

          <div className="grid gap-1.5">
            <Label htmlFor="task-title" className="sr-only">
              {t("tasks.fields.title")}
            </Label>
            <Input
              id="task-title"
              autoFocus
              value={title}
              onChange={(event) => {
                setTitle(event.target.value);
                setTitleError(false);
              }}
              placeholder={t("tasks.titlePlaceholder")}
              className="h-10 text-base"
              aria-invalid={titleError}
              aria-describedby="task-title-error"
            />
            {titleError && (
              <p id="task-title-error" className="text-xs text-destructive">
                {t("validation.taskTitleInvalid")}
              </p>
            )}
          </div>

          <Textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder={t("tasks.descriptionPlaceholder")}
            rows={4}
            aria-label={t("tasks.fields.description")}
          />

          <div className="flex flex-wrap gap-2">
            <StatusPicker value={statusId} onChange={setStatusId}>
              <Button type="button" variant="outline" className={chipClass}>
                {status && <StatusIcon status={status} />}
                {status ? statusName(status) : t("tasks.fields.status")}
              </Button>
            </StatusPicker>
            <PriorityPicker value={priority} onChange={setPriority}>
              <Button type="button" variant="outline" className={chipClass}>
                <PriorityIcon priority={priority} />
                {t(`tasks.priority.${priority}`)}
              </Button>
            </PriorityPicker>
            <AssigneePicker value={assigneeId} onChange={setAssigneeId}>
              <Button type="button" variant="outline" className={chipClass}>
                {assignee ? (
                  <UserAvatar
                    name={assignee.profile?.full_name ?? assignee.profile?.email}
                    avatarUrl={assignee.profile?.avatar_url}
                    className="h-4 w-4 text-[8px]"
                  />
                ) : (
                  <UserCircle2 className="h-3.5 w-3.5" />
                )}
                {assignee ? (assignee.profile?.full_name ?? assignee.profile?.email) : t("tasks.unassigned")}
              </Button>
            </AssigneePicker>
            <DatePicker value={dueDate} onChange={setDueDate}>
              <Button type="button" variant="outline" className={chipClass}>
                <CalendarDays className="h-3.5 w-3.5" />
                {dueDate
                  ? format.dateTime(parseDateOnly(dueDate), { month: "short", day: "numeric" })
                  : t("tasks.fields.dueDate")}
              </Button>
            </DatePicker>
          </div>

          <DialogFooter className="items-center sm:justify-between">
            <label className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
              <Checkbox checked={keepOpen} onCheckedChange={(checked) => setKeepOpen(checked === true)} />
              {t("tasks.createMore")}
            </label>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                {t("common.cancel")}
              </Button>
              <Button type="submit" loading={createTask.isPending} disabled={!statusId}>
                {t("tasks.create")}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
