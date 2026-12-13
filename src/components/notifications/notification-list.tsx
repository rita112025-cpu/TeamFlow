// =============================================================================
// NotificationList：通知列表（鈴鐺下拉與通知頁共用）
// 點擊一則通知 = 標記已讀並前往對應頁面；懸停時可刪除。
// =============================================================================
"use client";

import Link from "next/link";
import { X } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { toast } from "sonner";

import { UserAvatar } from "@/components/shared/user-avatar";
import { Button } from "@/components/ui/button";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import { useDeleteNotification, useMarkRead, type NotificationItem } from "@/hooks/queries/use-notifications";
import { toErrorKey } from "@/lib/app-error";
import { cn } from "@/lib/utils";

import { useNotificationText } from "./use-notification-text";

interface NotificationListProps {
  items: NotificationItem[];
  /** 點擊通知後的回呼（鈴鐺下拉用來關閉） */
  onNavigate?: () => void;
  className?: string;
}

export function NotificationList({ items, onNavigate, className }: NotificationListProps) {
  const t = useTranslations();
  const format = useFormatter();
  const { workspace } = useWorkspace();
  const describe = useNotificationText();
  const markRead = useMarkRead(workspace.id);
  const remove = useDeleteNotification(workspace.id);

  return (
    <ul className={cn("divide-y", className)}>
      {items.map((item) => {
        const actorName = item.actor?.full_name ?? item.actor?.email ?? null;
        const { text, excerpt, href } = describe(item, actorName);
        const unread = item.read_at === null;
        return (
          <li key={item.id} className="group relative">
            <Link
              href={href}
              onClick={() => {
                if (unread) markRead.mutate([item.id]);
                onNavigate?.();
              }}
              className={cn(
                "flex items-start gap-3 px-3 py-3 pr-9 transition-colors hover:bg-accent/50",
                unread && "bg-primary/5",
              )}
            >
              <UserAvatar name={actorName} avatarUrl={item.actor?.avatar_url} className="mt-0.5 h-8 w-8 text-xs" />
              <div className="min-w-0 flex-1">
                <p className={cn("text-sm", unread && "font-medium")}>{text}</p>
                {excerpt && <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{excerpt}</p>}
                <time className="mt-1 block text-xs text-muted-foreground" dateTime={item.created_at}>
                  {format.relativeTime(new Date(item.created_at))}
                </time>
              </div>
              {unread && (
                <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-primary" role="img" aria-label={t("notifications.unread")} />
              )}
            </Link>
            <Button
              variant="ghost"
              size="icon"
              className="absolute right-1 top-1 h-6 w-6 opacity-0 focus-visible:opacity-100 group-hover:opacity-100"
              aria-label={t("notifications.remove")}
              onClick={() =>
                remove.mutate(item.id, { onError: (error) => toast.error(t(toErrorKey(error))) })
              }
            >
              <X />
            </Button>
          </li>
        );
      })}
    </ul>
  );
}

export function NotificationListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="divide-y" role="status" aria-live="polite">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex items-start gap-3 px-3 py-3">
          <div className="h-8 w-8 shrink-0 animate-pulse rounded-full bg-muted" />
          <div className="flex-1 space-y-2">
            <div className="h-4 w-3/4 animate-pulse rounded bg-muted" />
            <div className="h-3 w-1/4 animate-pulse rounded bg-muted" />
          </div>
        </div>
      ))}
    </div>
  );
}
