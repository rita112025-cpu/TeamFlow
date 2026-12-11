// =============================================================================
// 前端資料操作的錯誤處理
// -----------------------------------------------------------------------------
// Client 端直接用 Supabase 讀寫時（受 RLS 保護），把錯誤轉成 AppError，
// 其 key 是 i18n key，useMutation 的 onError 直接 toast.error(t(key))。
//
// 注意：RLS 擋下 UPDATE / DELETE 時 Supabase「不會」回錯誤，只是影響 0 列；
// 因此寫入一律加 .select() 並用 assertAffected 檢查，才不會誤以為成功。
// =============================================================================
import type { PostgrestError } from "@supabase/supabase-js";

import { PG_UNIQUE_VIOLATION, mapDbError } from "@/lib/action-result";

export class AppError extends Error {
  constructor(public readonly key: string) {
    super(key);
    this.name = "AppError";
  }
}

/** 任意錯誤 → i18n key */
export function toErrorKey(error: unknown): string {
  return error instanceof AppError ? error.key : "errors.unknown";
}

/**
 * 把 Supabase 回應的 error 轉成 AppError 拋出。
 * uniqueKey：unique 衝突時要顯示的訊息（例如 slug 重複 → errors.slugTaken）
 */
export function throwIfError(error: PostgrestError | null, uniqueKey?: string): void {
  if (!error) return;
  if (uniqueKey && error.code === PG_UNIQUE_VIOLATION) throw new AppError(uniqueKey);
  console.error("Supabase 錯誤", error.code, error.message);
  throw new AppError(mapDbError(error));
}

/** 寫入後確認至少影響一列，否則視為沒有權限 */
export function assertAffected<T>(rows: T[] | null): T[] {
  if (!rows || rows.length === 0) throw new AppError("errors.permissionDenied");
  return rows;
}
