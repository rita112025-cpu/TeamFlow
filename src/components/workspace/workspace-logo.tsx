// =============================================================================
// WorkspaceLogo：workspace 方形標誌；沒有上傳 Logo 時顯示名稱縮寫
// =============================================================================
import { cn, getInitials } from "@/lib/utils";

interface WorkspaceLogoProps {
  name: string;
  logoUrl: string | null;
  className?: string;
}

export function WorkspaceLogo({ name, logoUrl, className }: WorkspaceLogoProps) {
  return (
    <span
      className={cn(
        "flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-md bg-primary text-[11px] font-semibold text-primary-foreground",
        className,
      )}
      aria-hidden
    >
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- 使用者上傳的圖，尺寸不固定且已是小圖
        <img src={logoUrl} alt="" className="h-full w-full object-cover" />
      ) : (
        getInitials(name)
      )}
    </span>
  );
}
