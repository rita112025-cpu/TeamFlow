// =============================================================================
// Next.js Middleware 入口
// 所有頁面請求都先經過這裡刷新 Supabase session（靜態資源與圖片除外）
// =============================================================================
import type { NextRequest } from "next/server";

import { updateSession } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    // 排除：Next 靜態檔、圖片最佳化、favicon、常見圖片副檔名、Stripe webhook（不需 session）
    "/((?!_next/static|_next/image|favicon.ico|api/stripe/webhook|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
