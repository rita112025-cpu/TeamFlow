// =============================================================================
// useNotificationText：把一則通知轉成要顯示的文字與跳轉連結
// 通知內容是資料庫 trigger 寫入的快照（payload），所以不需要再查任務 / 留言。
// =============================================================================
"use client";

import { useCallback } from "react";
import { useTranslations } from "next-intl";

import { useWorkspace } from "@/components/workspace/workspace-provider";
import { useMembers } from "@/hooks/queries/use-members";
import { ROLES } from "@/lib/permissions";
import type { Tables } from "@/types/database";

export interface NotificationDescriptor {
  text: string;
  /** 留言摘要（mention / comment 才有） */
  excerpt: string | null;
  href: string;
}

type NotificationLike = Pick<Tables<"notifications">, "type" | "task_id" | "payload">;

function payloadString(payload: NotificationLike["payload"], key: string): string | null {
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) return null;
  const value = payload[key];
  return typeof value === "string" ? value : null;
}

export function useNotificationText(): (notification: NotificationLike, actorName: string | null) => NotificationDescriptor {
  const t = useTranslations("notifications");
  const tRoles = useTranslations("roles");
  const { workspace } = useWorkspace();
  const { data: members } = useMembers(workspace.id);

  return useCallback(
    (notification, actorName) => {
      const actor = actorName ?? t("someone");
      const base = `/w/${workspace.slug}`;
      const taskTitle = payloadString(notification.payload, "task_title") ?? t("aTask");
      const projectId = payloadString(notification.payload, "project_id");
      const taskHref =
        notification.task_id && projectId ? `${base}/projects/${projectId}?task=${notification.task_id}` : base;
      const roleLabel = (value: string | null): string =>
        value && (ROLES as readonly string[]).includes(value) ? tRoles(value as (typeof ROLES)[number]) : (value ?? "");

      switch (notification.type) {
        case "mention":
          return {
            text: t("mention", { actor, task: taskTitle }),
            excerpt: payloadString(notification.payload, "excerpt"),
            href: taskHref,
          };
        case "assigned":
          return { text: t("assigned", { actor, task: taskTitle }), excerpt: null, href: taskHref };
        case "comment":
          return {
            text: t("comment", { actor, task: taskTitle }),
            excerpt: payloadString(notification.payload, "excerpt"),
            href: taskHref,
          };
        case "invite_accepted": {
          const userId = payloadString(notification.payload, "user_id");
          const member = members?.find((item) => item.user_id === userId);
          const name = member?.profile?.full_name ?? member?.profile?.email ?? t("someone");
          return { text: t("inviteAccepted", { name }), excerpt: null, href: `${base}/settings/members` };
        }
        case "role_changed":
          return {
            text: t("roleChanged", {
              actor,
              from: roleLabel(payloadString(notification.payload, "from")),
              to: roleLabel(payloadString(notification.payload, "to")),
            }),
            excerpt: null,
            href: `${base}/settings/members`,
          };
        case "billing":
          return { text: t("billing"), excerpt: null, href: `${base}/settings/billing` };
        default:
          return { text: t("generic", { actor }), excerpt: null, href: base };
      }
    },
    [t, tRoles, workspace.slug, members],
  );
}
