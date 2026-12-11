// =============================================================================
// 專案列表載入骨架
// =============================================================================
import { Skeleton } from "@/components/ui/skeleton";

import { ProjectGridSkeleton } from "./projects-list";

export default function ProjectsLoading() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-8 sm:py-10">
      <Skeleton className="h-8 w-40" />
      <Skeleton className="mt-2 h-4 w-28" />
      <Skeleton className="mb-4 mt-6 h-9 w-52" />
      <ProjectGridSkeleton />
    </div>
  );
}
