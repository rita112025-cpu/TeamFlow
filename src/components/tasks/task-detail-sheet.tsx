// =============================================================================
// TaskDetailSheet：任務詳情（右側滑出面板，網址 ?task=<id>）
// -----------------------------------------------------------------------------
// 標題（直接編輯）、屬性（狀態、優先級、指派人、開始 / 截止日、標籤）、
// Markdown 說明、子任務、附件、留言 / 活動紀錄。
// 資料來自專案任務快取，所以這裡的修改會立即反映在看板 / 列表 / 行事曆 / 時間軸。
// =============================================================================
"use client";

import { useEffect, useState } from "react";
import {
  CalendarClock,
  CalendarDays,
  CornerLeftUp,
  Link2,
  MoreHorizontal,
  SearchX,
  Tag,
  Trash2,
  UserCircle2,
  X,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { toast } from "sonner";

import { EmptyState } from "@/components/shared/empty-state";
import { UserAvatar } from "@/components/shared/user-avatar";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { PresenceAvatars } from "@/components/shared/presence-avatars";
import { usePresence } from "@/components/workspace/presence-provider";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import { useDeleteTask, type Task } from "@/hooks/queries/use-tasks";
import { toErrorKey } from "@/lib/app-error";
import { isOverdue, parseDateOnly, taskKey } from "@/lib/tasks";
import { cn } from "@/lib/utils";

import { TaskActivity } from "./detail/task-activity";
import { TaskAttachments } from "./detail/task-attachments";
import { TaskComments } from "./detail/task-comments";
import { TaskDescription } from "./detail/task-description";
import { TaskDocs } from "./detail/task-docs";
import { TaskSubtasks } from "./detail/task-subtasks";
import { useProjectContext } from "./project-context";
import { LabelChip, PriorityIcon, StatusIcon, useStatusName } from "./task-atoms";
import { AssigneePicker, DatePicker, LabelPicker, PriorityPicker, StatusPicker } from "./task-pickers";
import { useTaskActions } from "./use-task-actions";

export function TaskDetailSheet({ taskId }: { taskId: string | null }) {
  const t = useTranslations("tasks");
  const { tasks, closeTask } = useProjectContext();
  const task = taskId ? tasks.find((item) => item.id === taskId) : undefined;

  return (
    <Sheet open={!!taskId} onOpenChange={(open) => !open && closeTask()}>
      <SheetContent side="right" className="w-full max-w-2xl p-0 sm:max-w-2xl" hideClose>
        {task ? (
          <TaskDetail key={task.id} task={task} />
        ) : (
          <div className="flex h-full flex-col">
            <SheetTitle className="sr-only">{t("notFoundTitle")}</SheetTitle>
            <div className="flex justify-end p-2">
              <Button variant="ghost" size="icon" onClick={closeTask} aria-label={t("close")}>
                <X />
              </Button>
            </div>
            <EmptyState icon={SearchX} title={t("notFoundTitle")} description={t("notFoundDesc")} className="m-6 border-none" />
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

function TaskDetail({ task }: { task: Task }) {
  const t = useTranslations();
  const format = useFormatter();
  const statusName = useStatusName();
  const { user, can } = useWorkspace();
  const { project, tasks, statusById, labelById, memberById, canEdit, openTask, closeTask } = useProjectContext();
  const { update, changeStatus, toggleLabel } = useTaskActions();
  const deleteTask = useDeleteTask(project.id);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const { viewers } = usePresence();

  const status = statusById.get(task.status_id);
  const assignee = task.assignee_id ? memberById.get(task.assignee_id) : undefined;
  const labels = task.labelIds.flatMap((id) => labelById.get(id) ?? []);
  const parent = task.parent_id ? tasks.find((item) => item.id === task.parent_id) : undefined;
  const creator = task.created_by ? memberById.get(task.created_by) : undefined;
  // 與 RLS 一致：Admin 以上可刪任何任務，Member 只能刪自己建立的
  const canDelete = canEdit && (can("manageProjects") || task.created_by === user.id);

  async function copyLink(): Promise<void> {
    const url = new URL(window.location.href);
    url.searchParams.set("task", task.id);
    try {
      await navigator.clipboard.writeText(url.toString());
      toast.success(t("common.copied"));
    } catch {
      toast.error(t("common.copyFailed"));
    }
  }

  function handleDelete(): void {
    deleteTask.mutate(task.id, {
      onSuccess: () => {
        toast.success(t("tasks.deleted"));
        setDeleteOpen(false);
        if (parent) openTask(parent.id);
        else closeTask();
      },
      onError: (error) => toast.error(t(toErrorKey(error))),
    });
  }

  const dateText = (value: string) => format.dateTime(parseDateOnly(value), { year: "numeric", month: "short", day: "numeric" });
  const propertyButton =
    "flex h-8 w-full min-w-0 items-center gap-2 rounded-md px-2 text-left text-sm transition-colors hover:bg-accent disabled:pointer-events-none";

  return (
    <div className="flex h-full flex-col">
      {/* ---------- 頂部工具列 ---------- */}
      <div className="flex items-center gap-1 border-b px-3 py-2">
        {parent && (
          <Button variant="ghost" size="sm" className="min-w-0 gap-1 text-xs" onClick={() => openTask(parent.id)}>
            <CornerLeftUp className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{parent.title}</span>
          </Button>
        )}
        <span className="font-mono text-xs text-muted-foreground">{taskKey(project.key, task.number)}</span>
        <div className="ml-auto flex items-center gap-1">
          <PresenceAvatars userIds={viewers({ taskId: task.id })} className="mr-1" />
          <Button variant="ghost" size="icon" onClick={copyLink} aria-label={t("tasks.copyLink")}>
            <Link2 />
          </Button>
          {canDelete && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label={t("tasks.moreActions")}>
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem destructive onSelect={() => setDeleteOpen(true)}>
                  <Trash2 />
                  {t("tasks.delete")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <Button variant="ghost" size="icon" onClick={closeTask} aria-label={t("tasks.close")}>
            <X />
          </Button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto scrollbar-thin">
        <div className="space-y-6 px-5 py-5 sm:px-6">
          {/* ---------- 標題 ---------- */}
          <TitleEditor task={task} canEdit={canEdit} />
          <SheetDescription className="sr-only">{t("tasks.detailDescription")}</SheetDescription>

          {/* ---------- 屬性 ---------- */}
          <dl className="grid grid-cols-[7rem_1fr] items-center gap-x-2 gap-y-1 text-sm sm:grid-cols-[8rem_1fr]">
            <dt className="text-muted-foreground">{t("tasks.fields.status")}</dt>
            <dd>
              <StatusPicker value={task.status_id} onChange={(statusId) => changeStatus(task, statusId)} disabled={!canEdit}>
                <button type="button" className={propertyButton}>
                  {status && <StatusIcon status={status} />}
                  <span className="truncate">{status ? statusName(status) : "—"}</span>
                </button>
              </StatusPicker>
            </dd>

            <dt className="text-muted-foreground">{t("tasks.fields.priority")}</dt>
            <dd>
              <PriorityPicker value={task.priority} onChange={(priority) => update(task, { priority })} disabled={!canEdit}>
                <button type="button" className={propertyButton}>
                  <PriorityIcon priority={task.priority} />
                  {t(`tasks.priority.${task.priority}`)}
                </button>
              </PriorityPicker>
            </dd>

            <dt className="text-muted-foreground">{t("tasks.fields.assignee")}</dt>
            <dd>
              <AssigneePicker value={task.assignee_id} onChange={(assignee_id) => update(task, { assignee_id })} disabled={!canEdit}>
                <button type="button" className={propertyButton}>
                  {assignee ? (
                    <>
                      <UserAvatar
                        name={assignee.profile?.full_name ?? assignee.profile?.email}
                        avatarUrl={assignee.profile?.avatar_url}
                        className="h-5 w-5 text-[9px]"
                      />
                      <span className="truncate">{assignee.profile?.full_name ?? assignee.profile?.email}</span>
                    </>
                  ) : (
                    <>
                      <UserCircle2 className="h-4 w-4 text-muted-foreground" />
                      <span className="text-muted-foreground">{t("tasks.unassigned")}</span>
                    </>
                  )}
                </button>
              </AssigneePicker>
            </dd>

            <dt className="text-muted-foreground">{t("tasks.fields.startDate")}</dt>
            <dd>
              <DatePicker
                value={task.start_date}
                onChange={(start_date) => update(task, { start_date })}
                toDate={task.due_date}
                disabled={!canEdit}
              >
                <button type="button" className={propertyButton}>
                  <CalendarClock className="h-4 w-4 text-muted-foreground" />
                  <span className={cn(!task.start_date && "text-muted-foreground")}>
                    {task.start_date ? dateText(task.start_date) : t("tasks.noDate")}
                  </span>
                </button>
              </DatePicker>
            </dd>

            <dt className="text-muted-foreground">{t("tasks.fields.dueDate")}</dt>
            <dd>
              <DatePicker
                value={task.due_date}
                onChange={(due_date) => update(task, { due_date })}
                fromDate={task.start_date}
                disabled={!canEdit}
              >
                <button type="button" className={propertyButton}>
                  <CalendarDays className={cn("h-4 w-4", isOverdue(task) ? "text-destructive" : "text-muted-foreground")} />
                  <span className={cn(!task.due_date && "text-muted-foreground", isOverdue(task) && "font-medium text-destructive")}>
                    {task.due_date ? dateText(task.due_date) : t("tasks.noDate")}
                  </span>
                  {isOverdue(task) && <span className="text-xs text-destructive">{t("tasks.overdue")}</span>}
                </button>
              </DatePicker>
            </dd>

            <dt className="self-start pt-1.5 text-muted-foreground">{t("tasks.fields.labels")}</dt>
            <dd>
              <LabelPicker value={task.labelIds} onToggle={(labelId, add) => toggleLabel(task, labelId, add)} disabled={!canEdit}>
                <button type="button" className={cn(propertyButton, "h-auto min-h-8 flex-wrap py-1")}>
                  {labels.length ? (
                    labels.map((label) => <LabelChip key={label.id} label={label} />)
                  ) : (
                    <>
                      <Tag className="h-4 w-4 text-muted-foreground" />
                      <span className="text-muted-foreground">{t("tasks.noLabelsSelected")}</span>
                    </>
                  )}
                </button>
              </LabelPicker>
            </dd>
          </dl>

          <Separator />

          {/* ---------- 說明 ---------- */}
          <section aria-labelledby="description-heading" className="space-y-2">
            <h3 id="description-heading" className="text-sm font-medium">
              {t("tasks.fields.description")}
            </h3>
            <TaskDescription task={task} canEdit={canEdit} />
          </section>

          {/* 子任務只有一層：子任務本身不再顯示子任務區塊 */}
          {!task.parent_id && <TaskSubtasks task={task} canEdit={canEdit} />}

          <TaskAttachments taskId={task.id} canEdit={canEdit} />

          <TaskDocs taskId={task.id} />

          <Separator />

          <Tabs defaultValue="comments">
            <TabsList>
              <TabsTrigger value="comments">{t("comments.title")}</TabsTrigger>
              <TabsTrigger value="activity">{t("activity.title")}</TabsTrigger>
            </TabsList>
            <TabsContent value="comments">
              <TaskComments taskId={task.id} canEdit={canEdit} />
            </TabsContent>
            <TabsContent value="activity">
              <TaskActivity taskId={task.id} />
            </TabsContent>
          </Tabs>

          <p className="text-xs text-muted-foreground">
            {t("tasks.createdBy", {
              name: creator?.profile?.full_name ?? creator?.profile?.email ?? t("activity.someone"),
              time: format.relativeTime(new Date(task.created_at)),
            })}
          </p>
        </div>
      </div>

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("tasks.deleteConfirmTitle", { key: taskKey(project.key, task.number) })}</AlertDialogTitle>
            <AlertDialogDescription>{t("tasks.deleteConfirmDescription")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteTask.isPending}>{t("common.cancel")}</AlertDialogCancel>
            <Button variant="destructive" loading={deleteTask.isPending} onClick={handleDelete}>
              {t("tasks.delete")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** 標題：直接在原地編輯，Enter 或失焦時儲存，Esc 還原 */
function TitleEditor({ task, canEdit }: { task: Task; canEdit: boolean }) {
  const t = useTranslations("tasks");
  const { update } = useTaskActions();
  const [draft, setDraft] = useState(task.title);

  useEffect(() => setDraft(task.title), [task.title]);

  function save(): void {
    const trimmed = draft.trim();
    if (!trimmed) {
      setDraft(task.title);
      return;
    }
    if (trimmed !== task.title) update(task, { title: trimmed.slice(0, 300) });
  }

  if (!canEdit) {
    return <SheetTitle className="text-xl font-semibold leading-snug">{task.title}</SheetTitle>;
  }

  return (
    <>
      <SheetTitle className="sr-only">{task.title}</SheetTitle>
      <Textarea
        value={draft}
        maxLength={300}
        rows={1}
        onChange={(event) => setDraft(event.target.value.replace(/\n/g, ""))}
        onBlur={save}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          }
          if (event.key === "Escape") {
            event.preventDefault();
            setDraft(task.title);
          }
        }}
        aria-label={t("fields.title")}
        className="min-h-0 resize-none border-transparent px-2 py-1 text-xl font-semibold leading-snug shadow-none [field-sizing:content] hover:border-input focus-visible:border-input"
      />
    </>
  );
}
