// =============================================================================
// 邀請頁載入骨架
// =============================================================================
import { Skeleton } from "@/components/ui/skeleton";

export default function InviteLoading() {
  return (
    <div className="flex min-h-dvh flex-col" role="status" aria-live="polite">
      <div className="flex h-14 items-center border-b px-4 sm:px-6">
        <Skeleton className="h-6 w-28" />
      </div>
      <div className="flex flex-1 items-center justify-center px-4">
        <div className="flex w-full max-w-sm flex-col items-center gap-3 rounded-lg border p-8">
          <Skeleton className="h-14 w-14 rounded-xl" />
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-4 w-40" />
          <Skeleton className="mt-4 h-9 w-full" />
          <Skeleton className="h-9 w-full" />
        </div>
      </div>
    </div>
  );
}
