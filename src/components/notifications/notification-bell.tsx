// =============================================================================
// NotificationBell：鈴鐺按鈕 + 未讀數 + 最近通知下拉
// =============================================================================
"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, Bell, BellOff, CheckCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import { useMarkAllRead, useNotifications, useUnreadCount } from "@/hooks/queries/use-notifications";
import { toErrorKey } from "@/lib/app-error";

import { NotificationList, NotificationListSkeleton } from "./notification-list";

export function NotificationBell() {
  const t = useTranslations();
  const { workspace } = useWorkspace();
  const [open, setOpen] = useState(false);
  const { data: unread = 0 } = useUnreadCount(workspace.id);
  const { data: items, isLoading, isError, refetch } = useNotifications(workspace.id, 10);
  const markAllRead = useMarkAllRead(workspace.id);

  const label = unread > 0 ? t("notifications.bellUnread", { count: unread }) : t("notifications.title");

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative shrink-0" aria-label={label}>
          <Bell />
          {unread > 0 && (
            <span
              className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-none text-primary-foreground"
              aria-hidden
            >
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" side="bottom" className="w-[min(24rem,calc(100vw-1.5rem))] p-0">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <h2 className="text-sm font-semibold">{t("notifications.title")}</h2>
          <Button
            variant="ghost"
            size="sm"
            disabled={unread === 0}
            loading={markAllRead.isPending}
            onClick={() => markAllRead.mutate(undefined, { onError: (error) => toast.error(t(toErrorKey(error))) })}
          >
            {!markAllRead.isPending && <CheckCheck />}
            {t("notifications.markAllRead")}
          </Button>
        </div>

        <div className="max-h-96 overflow-y-auto scrollbar-thin">
          {isLoading ? (
            <NotificationListSkeleton rows={3} />
          ) : isError ? (
            <div className="flex flex-col items-center gap-2 px-4 py-8 text-center text-sm text-muted-foreground">
              <AlertTriangle className="h-5 w-5" />
              <p>{t("errors.genericTitle")}</p>
              <Button size="sm" variant="outline" onClick={() => refetch()}>
                {t("common.retry")}
              </Button>
            </div>
          ) : !items?.length ? (
            <div className="flex flex-col items-center gap-2 px-4 py-10 text-center text-sm text-muted-foreground">
              <BellOff className="h-6 w-6" />
              <p>{t("notifications.empty")}</p>
            </div>
          ) : (
            <NotificationList items={items} onNavigate={() => setOpen(false)} />
          )}
        </div>

        <div className="border-t p-1">
          <Button asChild variant="ghost" size="sm" className="w-full" onClick={() => setOpen(false)}>
            <Link href={`/w/${workspace.slug}/notifications`}>{t("notifications.viewAll")}</Link>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
