// =============================================================================
// NotificationRealtime：訂閱新通知並跳出 toast（不渲染任何畫面）
// 放在 AppShell 內，整個 workspace 的頁面都會即時收到通知。
// =============================================================================
"use client";

import { useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { useWorkspace } from "@/components/workspace/workspace-provider";
import { useMembers } from "@/hooks/queries/use-members";
import { useNotificationsRealtime } from "@/hooks/queries/use-notifications";
import type { Tables } from "@/types/database";

import { useNotificationText } from "./use-notification-text";

export function NotificationRealtime() {
  const t = useTranslations("notifications");
  const router = useRouter();
  const { workspace, user } = useWorkspace();
  const { data: members } = useMembers(workspace.id);
  const describe = useNotificationText();

  // 用 ref 保持 callback 穩定，避免成員 / 語系變動時重新訂閱
  const handlerRef = useRef<(notification: Tables<"notifications">) => void>(() => undefined);
  handlerRef.current = (notification) => {
    const actor = members?.find((member) => member.user_id === notification.actor_id)?.profile;
    const { text, href } = describe(notification, actor?.full_name ?? actor?.email ?? null);
    toast(text, { action: { label: t("open"), onClick: () => router.push(href) } });
  };
  const onNew = useCallback((notification: Tables<"notifications">) => handlerRef.current(notification), []);

  useNotificationsRealtime(workspace.id, user.id, onNew);
  return null;
}
