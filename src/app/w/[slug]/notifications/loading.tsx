// =============================================================================
// 通知頁載入骨架
// =============================================================================
import { NotificationListSkeleton } from "@/components/notifications/notification-list";
import { Skeleton } from "@/components/ui/skeleton";

export default function NotificationsLoading() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-8 sm:py-10">
      <Skeleton className="h-8 w-32" />
      <Skeleton className="mt-2 h-4 w-56" />
      <Skeleton className="mt-6 h-9 w-40" />
      <div className="mt-4 overflow-hidden rounded-lg border">
        <NotificationListSkeleton rows={6} />
      </div>
    </div>
  );
}
