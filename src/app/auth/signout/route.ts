// =============================================================================
// /auth/signout：登出
// -----------------------------------------------------------------------------
// POST：使用者選單的「登出」按鈕（表單送出，無 JS 也能用）
//   - 表單可帶 next，登出後到登入頁並在登入後回到該頁（邀請頁「切換帳號」用）
// GET：只給伺服器內部導向使用（帳號被停用時 requireUser 會導來這裡）。
//   為了避免其他網站用 <img src="/auth/signout"> 讓使用者被登出（CSRF），
//   GET 只有在「目前登入的帳號確實已被停用」時才會登出，其他情況直接導回首頁。
// =============================================================================
import { NextResponse, type NextRequest } from "next/server";

import { isUserDisabled } from "@/lib/auth";
import { loginUrl, resolveNextPath } from "@/lib/redirect";
import { createClient } from "@/lib/supabase/server";

async function signOutAndRedirect(target: string, origin: string): Promise<NextResponse> {
  const supabase = await createClient();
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
  const { origin } = request.nextUrl;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user && (await isUserDisabled(supabase, user.id))) {
    return signOutAndRedirect("/login?error=account_disabled", origin);
  }
  return NextResponse.redirect(new URL(user ? "/onboarding" : "/login", origin), { status: 303 });
}
