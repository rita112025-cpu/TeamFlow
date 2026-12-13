// =============================================================================
// 活動紀錄載入骨架
// =============================================================================
import { FeedSkeleton } from "@/components/activity/activity-feed";
import { Skeleton } from "@/components/ui/skeleton";

export default function ActivityLoading() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-8 sm:py-10">
      <Skeleton className="h-8 w-40" />
      <Skeleton className="mt-2 h-4 w-64" />
      <div className="mt-6">
        <FeedSkeleton />
      </div>
    </div>
  );
}
