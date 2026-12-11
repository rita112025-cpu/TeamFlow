// =============================================================================
// TeamFlow Logo：圖形標誌 + 文字。showText=false 時只顯示圖形（側欄收合用）
// =============================================================================
import { cn } from "@/lib/utils";

interface LogoProps {
  className?: string;
  showText?: boolean;
}

export function Logo({ className, showText = true }: LogoProps) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", className)}>
      {/* 三條遞增的流線，象徵任務在看板間流動 */}
      <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0" aria-hidden>
        <rect width="24" height="24" rx="6" className="fill-primary" />
        <path
          d="M6 8h7M6 12h10M6 16h12"
          className="stroke-primary-foreground"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
      {showText && <span>TeamFlow</span>}
    </span>
  );
}
