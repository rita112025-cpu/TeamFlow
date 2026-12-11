// =============================================================================
// 專案頁載入骨架（標題 + 工具列 + 看板欄位）
// =============================================================================
import { BoardSkeleton } from "@/components/tasks/view-skeletons";
import { Skeleton } from "@/components/ui/skeleton";

export default function ProjectLoading() {
  return (
    <div className="flex h-full flex-col gap-4 px-4 py-5 sm:px-6" role="status" aria-live="polite">
      <div className="flex items-center gap-3">
        <Skeleton className="h-8 w-8 rounded-md" />
        <Skeleton className="h-6 w-48" />
      </div>
      <Skeleton className="h-9 w-full max-w-xl" />
      <BoardSkeleton />
    </div>
  );
}
