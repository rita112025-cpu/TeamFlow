// =============================================================================
// TaskActivity：任務活動紀錄（由 DB trigger 寫入，使用者無法偽造）
// 把 action + metadata 轉成一句話，例如「Rita 將狀態從 Todo 改為 Done」
// =============================================================================
"use client";

import { History } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { UserAvatar } from "@/components/shared/user-avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { metaString, useTaskActivity, type Activity } from "@/hooks/queries/use-task-details";
import { PRIORITIES, parseDateOnly, type Priority } from "@/lib/tasks";

import { useProjectContext } from "../project-context";
import { useStatusName } from "../task-atoms";

/** 有對應文案的 action；其他的顯示通用文字 */
const KNOWN_ACTIONS = new Set([
  "task.created",
  "task.title_changed",
  "task.status_changed",
  "task.assigned",
  "task.unassigned",
  "task.priority_changed",
  "task.due_date_changed",
  "task.completed",
  "comment.created",
  "attachment.added",
]);

export function TaskActivity({ taskId }: { taskId: string }) {
  const t = useTranslations("activity");
  const format = useFormatter();
  const { data: activities, isLoading } = useTaskActivity(taskId);

  if (isLoading) {
    return (
      <div className="space-y-2">
        <Skeleton className="h-5 w-full" />
        <Skeleton className="h-5 w-2/3" />
      </div>
    );
  }

  if (!activities?.length) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <History className="h-4 w-4" />
        {t("empty")}
      </p>
    );
  }

  return (
    <ol className="relative space-y-3 border-l pl-4">
      {activities.map((activity) => (
        <li key={activity.id} className="relative flex items-start gap-2 text-sm">
          <span className="absolute -left-[1.3rem] top-1.5 h-2 w-2 rounded-full border-2 border-background bg-muted-foreground/50" aria-hidden />
          <UserAvatar
            name={activity.actor?.full_name ?? activity.actor?.email}
            avatarUrl={activity.actor?.avatar_url}
            className="h-5 w-5 text-[9px]"
          />
          <div className="min-w-0 flex-1">
            <ActivitySentence activity={activity} />
            <time className="block text-xs text-muted-foreground" dateTime={activity.created_at}>
              {format.relativeTime(new Date(activity.created_at))}
            </time>
          </div>
        </li>
      ))}
    </ol>
  );
}

function ActivitySentence({ activity }: { activity: Activity }) {
  const t = useTranslations();
  const format = useFormatter();
  const { memberById } = useProjectContext();
  const statusName = useStatusName();
  const actor = activity.actor?.full_name ?? activity.actor?.email ?? t("activity.someone");
  const from = metaString(activity.metadata, "from");
  const to = metaString(activity.metadata, "to");

  const memberLabel = (id: string | null): string => {
    if (!id) return t("tasks.unassigned");
    const member = memberById.get(id);
    return member?.profile?.full_name ?? member?.profile?.email ?? t("activity.formerMember");
  };
  const priorityLabel = (value: string | null): string =>
    value && PRIORITIES.includes(value as Priority) ? t(`tasks.priority.${value}`) : t("tasks.priority.none");
  const dateLabel = (value: string | null): string =>
    value ? format.dateTime(parseDateOnly(value), { month: "short", day: "numeric", year: "numeric" }) : t("activity.noDate");

  const values: Record<string, string> = {
    actor,
    from: from ?? "",
    to: to ?? "",
    file: metaString(activity.metadata, "file_name") ?? "",
  };
  if (activity.action === "task.assigned" || activity.action === "task.unassigned") {
    values.from = memberLabel(from);
    values.to = memberLabel(to);
  }
  if (activity.action === "task.status_changed") {
    values.from = from ? statusName({ name: from }) : "";
    values.to = to ? statusName({ name: to }) : "";
  }
  if (activity.action === "task.priority_changed") {
    values.from = priorityLabel(from);
    values.to = priorityLabel(to);
  }
  if (activity.action === "task.due_date_changed") {
    values.from = dateLabel(from);
    values.to = dateLabel(to);
  }

  const key = KNOWN_ACTIONS.has(activity.action) ? activity.action.replace(".", "_") : "other";
  return <p className="text-sm text-muted-foreground">{t(`activity.${key}`, values)}</p>;
}
