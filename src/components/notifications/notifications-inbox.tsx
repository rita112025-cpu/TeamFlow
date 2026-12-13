// =============================================================================
// NotificationsInbox：通知頁（全部 / 未讀）
// =============================================================================
"use client";

import { useState } from "react";
import { AlertTriangle, Bell, BellOff, CheckCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import { useMarkAllRead, useNotifications, useUnreadCount } from "@/hooks/queries/use-notifications";
import { toErrorKey } from "@/lib/app-error";

import { NotificationList, NotificationListSkeleton } from "./notification-list";

type Filter = "all" | "unread";

export function NotificationsInbox() {
  const t = useTranslations();
  const { workspace } = useWorkspace();
  const [filter, setFilter] = useState<Filter>("all");
  const { data: items, isLoading, isError, refetch } = useNotifications(workspace.id, 100);
  const { data: unread = 0 } = useUnreadCount(workspace.id);
  const markAllRead = useMarkAllRead(workspace.id);

  const visible = filter === "unread" ? (items ?? []).filter((item) => item.read_at === null) : (items ?? []);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-8 sm:py-10">
      <PageHeader
        title={t("notifications.title")}
        description={t("notifications.subtitle")}
        actions={
          <Button
            variant="outline"
            disabled={unread === 0}
            loading={markAllRead.isPending}
            onClick={() => markAllRead.mutate(undefined, { onError: (error) => toast.error(t(toErrorKey(error))) })}
          >
            {!markAllRead.isPending && <CheckCheck />}
            {t("notifications.markAllRead")}
          </Button>
        }
      />

      <Tabs value={filter} onValueChange={(value) => setFilter(value as Filter)} className="mt-6">
        <TabsList>
          <TabsTrigger value="all">{t("notifications.all")}</TabsTrigger>
          <TabsTrigger value="unread">
            {t("notifications.unreadTab")}
            {unread > 0 && <span className="ml-1.5 rounded-full bg-primary px-1.5 text-[10px] text-primary-foreground">{unread}</span>}
          </TabsTrigger>
        </TabsList>
      </Tabs>

      <div className="mt-4 overflow-hidden rounded-lg border">
        {isLoading ? (
          <NotificationListSkeleton rows={6} />
        ) : isError ? (
          <EmptyState
            icon={AlertTriangle}
            title={t("errors.genericTitle")}
            description={t("errors.genericDesc")}
            className="border-0"
            action={<Button onClick={() => refetch()}>{t("common.retry")}</Button>}
          />
        ) : visible.length === 0 ? (
          <EmptyState
            icon={filter === "unread" ? BellOff : Bell}
            title={filter === "unread" ? t("notifications.emptyUnread") : t("notifications.empty")}
            description={t("notifications.emptyDesc")}
            className="border-0"
          />
        ) : (
          <NotificationList items={visible} />
        )}
      </div>
    </div>
  );
}
