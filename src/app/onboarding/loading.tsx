// =============================================================================
// Onboarding 載入骨架
// =============================================================================
import { Skeleton } from "@/components/ui/skeleton";

export default function OnboardingLoading() {
  return (
    <div className="flex min-h-dvh flex-col" role="status" aria-live="polite">
      <div className="flex h-14 items-center justify-between border-b px-4 sm:px-6">
        <Skeleton className="h-6 w-28" />
        <Skeleton className="h-7 w-7 rounded-full" />
      </div>
      <div className="flex flex-1 items-center justify-center px-4">
        <div className="w-full max-w-md space-y-4 rounded-lg border p-8">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
        </div>
      </div>
    </div>
  );
}
