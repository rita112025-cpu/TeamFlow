// =============================================================================
// Workspace 首頁載入骨架
// =============================================================================
import { Skeleton } from "@/components/ui/skeleton";

export default function WorkspaceLoading() {
  return (
    <div className="mx-auto w-full max-w-4xl space-y-4 px-4 py-8 sm:px-6 sm:py-12" role="status" aria-live="polite">
      <Skeleton className="h-8 w-64" />
      <Skeleton className="h-4 w-80 max-w-full" />
      <Skeleton className="mt-8 h-40 w-full" />
    </div>
  );
}
