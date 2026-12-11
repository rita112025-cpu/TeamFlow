// =============================================================================
// 各視圖的載入骨架
// =============================================================================
import { Skeleton } from "@/components/ui/skeleton";

export function BoardSkeleton() {
  return (
    <div className="flex gap-3 overflow-hidden">
      {[3, 2, 4, 1].map((cards, column) => (
        <div key={column} className="w-72 shrink-0 space-y-2 rounded-lg bg-muted/40 p-2">
          <Skeleton className="h-5 w-24" />
          {Array.from({ length: cards }).map((_, index) => (
            <Skeleton key={index} className="h-20 w-full rounded-md" />
          ))}
        </div>
      ))}
    </div>
  );
}

export function ListSkeleton() {
  return (
    <div className="divide-y rounded-lg border">
      {Array.from({ length: 8 }).map((_, index) => (
        <div key={index} className="flex items-center gap-3 px-4 py-2.5">
          <Skeleton className="h-4 w-4 rounded-full" />
          <Skeleton className="h-4 w-14" />
          <Skeleton className="h-4 flex-1" />
          <Skeleton className="h-6 w-6 rounded-full" />
        </div>
      ))}
    </div>
  );
}
