// =============================================================================
// /auth/signout：登出
// -----------------------------------------------------------------------------
// POST：使用者選單的「登出」按鈕（表單送出，無 JS 也能用）
//   - 表單可帶 next，登出後到登入頁並在登入後回到該頁（邀請頁「切換帳號」用）
// GET：只給伺服器內部導向使用（帳號被停用時 requireUser 會導來這裡），
//   畫面上不會有指向它的 <Link>，避免被預先載入（prefetch）而誤登出。
// =============================================================================
import { NextResponse, type NextRequest } from "next/server";

import { loginUrl, resolveNextPath } from "@/lib/redirect";
import { createClient } from "@/lib/supabase/server";

async function signOutAndRedirect(target: string, origin: string): Promise<NextResponse> {
  const supabase = createClient();
  // scope: local 只清除這台裝置的 session，不影響使用者在其他裝置的登入
  await supabase.auth.signOut({ scope: "local" });
  // 303：讓瀏覽器把 POST 轉成 GET 去讀目標頁
  return NextResponse.redirect(new URL(target, origin), { status: 303 });
}

export async function POST(request: NextRequest) {
  const { origin } = request.nextUrl;
  // 非表單請求（例如沒有 body 的 POST）讀不到 formData，視為沒有 next
  const formData = await request.formData().catch(() => null);
  const rawNext = formData?.get("next");
  const target = typeof rawNext === "string" && rawNext ? loginUrl(resolveNextPath(rawNext, origin)) : "/";
  return signOutAndRedirect(target, origin);
}

export async function GET(request: NextRequest) {
  const { origin, searchParams } = request.nextUrl;
  const target = searchParams.get("reason") === "account_disabled" ? "/login?error=account_disabled" : "/login";
  return signOutAndRedirect(target, origin);
}
