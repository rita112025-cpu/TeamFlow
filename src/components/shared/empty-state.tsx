// =============================================================================
// EmptyState：沒有資料時的提示區塊（全站共用）
// 規範：每個列表頁在資料為空時都要顯示它，不可留白。
// 用法：<EmptyState icon={FolderKanban} title="還沒有專案" description="..." action={<Button>建立</Button>} />
// =============================================================================
import type { LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";

interface EmptyStateProps {
  /** lucide 圖示元件 */
  icon: LucideIcon;
  title: string;
  description?: string;
  /** 主要行動按鈕（可選） */
  action?: React.ReactNode;
  className?: string;
}

export function EmptyState({ icon: Icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-lg border border-dashed px-6 py-14 text-center",
        className,
      )}
    >
      <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-lg border bg-muted/50">
        <Icon className="h-5 w-5 text-muted-foreground" aria-hidden />
      </div>
      <h3 className="text-sm font-semibold">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
