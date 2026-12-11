// =============================================================================
// 全域 Loading：路由切換時若子層沒有自己的 loading.tsx，就顯示這個骨架
// =============================================================================
import { Skeleton } from "@/components/ui/skeleton";

export default function RootLoading() {
  return (
    <div className="container flex min-h-dvh flex-col gap-6 py-10" role="status" aria-live="polite">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-4 w-80 max-w-full" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <Skeleton key={index} className="h-32" />
        ))}
      </div>
    </div>
  );
}
