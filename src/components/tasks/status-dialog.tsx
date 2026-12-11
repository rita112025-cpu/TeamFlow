// =============================================================================
// 看板欄位管理（Admin 以上）
// - StatusDialog：新增 / 編輯欄位（名稱、顏色、類別）
//   類別決定系統語意：進入 done 類別的欄位 = 任務完成（completed_at 由 DB trigger 設定）
// - DeleteStatusDialog：刪除欄位；欄位內有任務時要選擇移到哪一欄
// =============================================================================
"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  useCreateStatus,
  useDeleteStatus,
  useUpdateStatus,
  type TaskStatus,
} from "@/hooks/queries/use-tasks";
import { toErrorKey } from "@/lib/app-error";
import { cn, positionBetween } from "@/lib/utils";

import { useProjectContext } from "./project-context";
import { StatusIcon, useStatusName } from "./task-atoms";

const CATEGORIES: TaskStatus["category"][] = ["backlog", "todo", "in_progress", "done", "canceled"];
const STATUS_COLORS = ["#94a3b8", "#64748b", "#3b82f6", "#f59e0b", "#8b5cf6", "#ec4899", "#22c55e", "#ef4444"];

interface StatusDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 傳入時為編輯模式 */
  status?: TaskStatus;
}

export function StatusDialog({ open, onOpenChange, status }: StatusDialogProps) {
  const t = useTranslations();
  const statusName = useStatusName();
  const { project, statuses } = useProjectContext();
  const createStatus = useCreateStatus(project.id);
  const updateStatus = useUpdateStatus(project.id);

  const [name, setName] = useState("");
  const [color, setColor] = useState(STATUS_COLORS[0] as string);
  const [category, setCategory] = useState<TaskStatus["category"]>("todo");
  const [nameError, setNameError] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(status ? statusName(status) : "");
    setColor(status?.color ?? (STATUS_COLORS[0] as string));
    setCategory(status?.category ?? "todo");
    setNameError(false);
    // statusName 每次 render 都是新函式，只在開啟時同步一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, status]);

  const pending = createStatus.isPending || updateStatus.isPending;

  function handleSubmit(event: React.FormEvent): void {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > 40) {
      setNameError(true);
      return;
    }
    const options = {
      onSuccess: () => {
        toast.success(t("common.saved"));
        onOpenChange(false);
      },
      onError: (error: unknown) => toast.error(t(toErrorKey(error))),
    };
    if (status) {
      updateStatus.mutate({ id: status.id, patch: { name: trimmed, color, category } }, options);
    } else {
      const last = statuses.at(-1)?.position ?? null;
      createStatus.mutate({ name: trimmed, color, category, position: positionBetween(last, null) }, options);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <form onSubmit={handleSubmit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{status ? t("board.editColumn") : t("board.addColumn")}</DialogTitle>
            <DialogDescription>{t("board.columnDescription")}</DialogDescription>
          </DialogHeader>

          <div className="grid gap-1.5">
            <Label htmlFor="status-name">{t("board.columnName")}</Label>
            <Input
              id="status-name"
              autoFocus
              value={name}
              maxLength={40}
              onChange={(event) => {
                setName(event.target.value);
                setNameError(false);
              }}
              aria-invalid={nameError}
            />
            {nameError && <p className="text-xs text-destructive">{t("validation.columnNameInvalid")}</p>}
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="status-category">{t("board.category")}</Label>
            <Select value={category} onValueChange={(value) => setCategory(value as TaskStatus["category"])}>
              <SelectTrigger id="status-category">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CATEGORIES.map((item) => (
                  <SelectItem key={item} value={item} description={t(`board.categoryHint.${item}`)}>
                    {t(`board.categories.${item}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-1.5">
            <Label>{t("projects.color")}</Label>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("projects.color")}>
              {STATUS_COLORS.map((item) => (
                <button
                  key={item}
                  type="button"
                  role="radio"
                  aria-checked={color === item}
                  aria-label={item}
                  onClick={() => setColor(item)}
                  className={cn(
                    "flex h-6 w-6 items-center justify-center rounded-full ring-offset-2 ring-offset-background transition-transform hover:scale-110",
                    color === item && "ring-2 ring-ring",
                  )}
                  style={{ backgroundColor: item }}
                >
                  {color === item && <Check className="h-3 w-3 text-white" />}
                </button>
              ))}
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" loading={pending}>
              {status ? t("common.save") : t("board.addColumn")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface DeleteStatusDialogProps {
  status: TaskStatus | null;
  onOpenChange: (open: boolean) => void;
}

export function DeleteStatusDialog({ status, onOpenChange }: DeleteStatusDialogProps) {
  const t = useTranslations();
  const statusName = useStatusName();
  const { project, statuses, tasks } = useProjectContext();
  const deleteStatus = useDeleteStatus(project.id);
  const others = statuses.filter((item) => item.id !== status?.id);
  const [moveToId, setMoveToId] = useState<string>("");

  useEffect(() => {
    setMoveToId(others[0]?.id ?? "");
    // 只在開啟不同欄位時重設
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status?.id]);

  const taskCount = status ? tasks.filter((task) => task.status_id === status.id).length : 0;

  function handleDelete(): void {
    if (!status) return;
    deleteStatus.mutate(
      { id: status.id, moveToId: taskCount > 0 ? moveToId : null },
      {
        onSuccess: () => {
          toast.success(t("board.columnDeleted"));
          onOpenChange(false);
        },
        onError: (error) => toast.error(t(toErrorKey(error))),
      },
    );
  }

  return (
    <AlertDialog open={!!status} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("board.deleteColumnTitle", { name: status ? statusName(status) : "" })}</AlertDialogTitle>
          <AlertDialogDescription>
            {others.length === 0
              ? t("board.cannotDeleteLast")
              : taskCount > 0
                ? t("board.deleteColumnWithTasks", { count: taskCount })
                : t("board.deleteColumnEmpty")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {taskCount > 0 && others.length > 0 && (
          <div className="grid gap-1.5">
            <Label htmlFor="move-to">{t("board.moveTasksTo")}</Label>
            <Select value={moveToId} onValueChange={setMoveToId}>
              <SelectTrigger id="move-to">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {others.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    <span className="flex items-center gap-2">
                      <StatusIcon status={item} />
                      {statusName(item)}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleteStatus.isPending}>{t("common.cancel")}</AlertDialogCancel>
          <Button
            variant="destructive"
            loading={deleteStatus.isPending}
            disabled={others.length === 0 || (taskCount > 0 && !moveToId)}
            onClick={handleDelete}
          >
            {t("board.deleteColumn")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
