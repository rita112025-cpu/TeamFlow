// =============================================================================
// ActivityRow：Activity Feed 的單筆紀錄
// 把 activities.action + metadata（trigger 寫入的快照）組成一句話，
// 並依類型連到任務 / 文件 / 專案。任務或專案被刪除後仍能顯示（資料在 metadata 裡）。
// =============================================================================
"use client";

import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";

import { useStatusName } from "@/components/tasks/task-atoms";
import { UserAvatar } from "@/components/shared/user-avatar";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import { useMembers } from "@/hooks/queries/use-members";
import { useProjects } from "@/hooks/queries/use-projects";
import type { FeedActivity } from "@/hooks/queries/use-activity";
import { ROLES } from "@/lib/permissions";
import { PRIORITIES, parseDateOnly, taskKey, type Priority } from "@/lib/tasks";

/** 已有對應文案的 action；其他的顯示通用文字 */
const KNOWN_ACTIONS = new Set([
  "project.created",
  "project.archived",
  "project.restored",
  "project.deleted",
  "task.created",
  "task.deleted",
  "task.title_changed",
  "task.status_changed",
  "task.assigned",
  "task.unassigned",
  "task.priority_changed",
  "task.due_date_changed",
  "task.completed",
  "comment.created",
  "attachment.added",
  "doc.created",
  "member.joined",
  "member.role_changed",
  "member.removed",
]);

function metaValue(metadata: FeedActivity["metadata"], key: string): string | number | null {
  if (typeof metadata !== "object" || metadata === null || Array.isArray(metadata)) return null;
  const value = metadata[key];
  return typeof value === "string" || typeof value === "number" ? value : null;
}

export function ActivityRow({ activity }: { activity: FeedActivity }) {
  const t = useTranslations();
  const format = useFormatter();
  const statusName = useStatusName();
  const { workspace } = useWorkspace();
  const { data: members } = useMembers(workspace.id);
  const { data: projects } = useProjects(workspace.id);

  const base = `/w/${workspace.slug}`;
  const meta = activity.metadata;
  const str = (key: string): string | null => {
    const value = metaValue(meta, key);
    return value === null ? null : String(value);
  };

  const memberName = (id: string | null): string => {
    if (!id) return t("tasks.unassigned");
    const member = members?.find((item) => item.user_id === id);
    return member?.profile?.full_name ?? member?.profile?.email ?? t("activity.formerMember");
  };
  const roleLabel = (value: string | null): string =>
    value && (ROLES as readonly string[]).includes(value) ? t(`roles.${value as (typeof ROLES)[number]}`) : (value ?? "");
  const priorityLabel = (value: string | null): string =>
    value && PRIORITIES.includes(value as Priority) ? t(`tasks.priority.${value as Priority}`) : t("tasks.priority.none");
  const dateLabel = (value: string | null): string =>
    value ? format.dateTime(parseDateOnly(value), { month: "short", day: "numeric", year: "numeric" }) : t("activity.noDate");

  const actorName = activity.actor?.full_name ?? activity.actor?.email ?? t("activity.someone");
  const projectKey = projects?.find((project) => project.id === activity.project_id)?.key ?? "";
  const taskNumber = metaValue(meta, "task_number");
  const taskTitle = str("task_title") ?? "";
  const task = taskNumber !== null ? `${taskKey(projectKey, Number(taskNumber))} ${taskTitle}`.trim() : taskTitle;

  const action = activity.action;
  const values: Record<string, string> = {
    actor: actorName,
    task,
    project: str("name") ?? "",
    title: str("title") ?? "",
    file: str("file_name") ?? "",
    from: str("from") ?? "",
    to: str("to") ?? "",
    name: memberName(str("user_id")),
  };
  if (action === "task.status_changed") {
    values.from = statusName({ name: str("from") ?? "" });
    values.to = statusName({ name: str("to") ?? "" });
  } else if (action === "task.assigned" || action === "task.unassigned") {
    values.from = memberName(str("from"));
    values.to = memberName(str("to"));
  } else if (action === "task.priority_changed") {
    values.from = priorityLabel(str("from"));
    values.to = priorityLabel(str("to"));
  } else if (action === "task.due_date_changed") {
    values.from = dateLabel(str("from"));
    values.to = dateLabel(str("to"));
  } else if (action === "member.role_changed") {
    values.from = roleLabel(str("from"));
    values.to = roleLabel(str("to"));
  }

  // 成員自己離開（actor 就是被移除的人）用不同文案
  const selfLeft = action === "member.removed" && activity.actor_id !== null && activity.actor_id === str("user_id");
  const key = selfLeft ? "member_left" : KNOWN_ACTIONS.has(action) ? action.replace(".", "_") : "other";

  let href: string | null = null;
  if (activity.task_id && activity.project_id) href = `${base}/projects/${activity.project_id}?task=${activity.task_id}`;
  else if (activity.doc_id) href = `${base}/docs/${activity.doc_id}`;
  else if (activity.project_id && action.startsWith("project.")) href = `${base}/projects/${activity.project_id}`;
  else if (action.startsWith("member.")) href = `${base}/settings/members`;

  const content = (
    <>
      <UserAvatar name={actorName} avatarUrl={activity.actor?.avatar_url} className="mt-0.5 h-7 w-7 text-[10px]" />
      <div className="min-w-0 flex-1">
        <p className="text-sm">{t(`feed.${key}`, values)}</p>
        <time className="text-xs text-muted-foreground" dateTime={activity.created_at}>
          {format.dateTime(new Date(activity.created_at), { hour: "numeric", minute: "2-digit" })}
        </time>
      </div>
    </>
  );

  const className = "flex items-start gap-3 px-3 py-2.5";
  return href ? (
    <Link href={href} className={`${className} transition-colors hover:bg-accent/50`}>
      {content}
    </Link>
  ) : (
    <div className={className}>{content}</div>
  );
}
