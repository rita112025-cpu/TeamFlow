// =============================================================================
// 文件列表載入骨架
// =============================================================================
import { DocsListSkeleton } from "@/components/docs/docs-list";
import { Skeleton } from "@/components/ui/skeleton";

export default function DocsLoading() {
  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-8 sm:py-10">
      <Skeleton className="h-8 w-32" />
      <Skeleton className="mt-2 h-4 w-64" />
      <Skeleton className="mt-6 h-9 w-full" />
      <div className="mt-4">
        <DocsListSkeleton />
      </div>
    </div>
  );
}
