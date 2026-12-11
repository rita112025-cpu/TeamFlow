// =============================================================================
// Skeleton（shadcn/ui）：資料載入中的灰色脈動佔位，每個頁面的 loading.tsx 都用它
// =============================================================================
import * as React from "react";

import { cn } from "@/lib/utils";

function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div aria-hidden className={cn("animate-pulse rounded-md bg-muted", className)} {...props} />;
}

export { Skeleton };
