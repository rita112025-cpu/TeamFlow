// =============================================================================
// 通用工具函式
// =============================================================================
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * 合併 Tailwind class：clsx 處理條件式，twMerge 解決衝突
 * （例如 cn("px-2", "px-4") → "px-4"）。shadcn/ui 元件都依賴它。
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/**
 * 取名字縮寫給頭貼 fallback 用：
 * 中文取第一個字（王小明 → 王），英文取前兩個單字字首（John Doe → JD）。
 */
export function getInitials(name: string | null | undefined): string {
  const trimmed = (name ?? "").trim();
  if (!trimmed) return "?";
  if (/[一-鿿]/.test(trimmed[0] ?? "")) return trimmed[0] ?? "?";
  return trimmed
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

/** 把任意字串轉成 workspace slug：小寫英數與連字號，長度 3–48 */
export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/[\s-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

/** 把位元組格式化成人類可讀大小（1536 → "1.5 KB"） */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[unitIndex]}`;
}

/**
 * 計算拖拉排序後的新 position：取前後兩筆中間值。
 * 放在最前面 → 前一筆不存在；放在最後 → 後一筆不存在。
 */
export function positionBetween(before: number | null, after: number | null): number {
  if (before === null && after === null) return 1000;
  if (before === null) return (after as number) - 1000;
  if (after === null) return before + 1000;
  return (before + after) / 2;
}
