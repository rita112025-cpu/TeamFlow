// =============================================================================
// GET /auth/callback
// -----------------------------------------------------------------------------
// 處理兩種回跳：
//   1. Google OAuth 登入完成
//   2. 使用 Supabase 預設信件範本（PKCE）時的 Email 驗證 / 重設密碼連結
// 兩者都帶 ?code=，用它換成 session cookie 後導向 next。
// =============================================================================
import { NextResponse, type NextRequest } from "next/server";

import { isUserDisabled } from "@/lib/auth";
import { resolveNextPath } from "@/lib/redirect";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = resolveNextPath(searchParams.get("next"), origin);

  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      if (await isUserDisabled(supabase, data.user.id)) {
        await supabase.auth.signOut({ scope: "local" });
        return NextResponse.redirect(new URL("/login?error=account_disabled", origin));
      }
      return NextResponse.redirect(new URL(next, origin));
    }
    console.error("exchangeCodeForSession 失敗", error.message);
  }

  // Supabase 會把錯誤放在 error_code（例如連結過期 otp_expired）
  const reason = searchParams.get("error_code") === "otp_expired" ? "link_expired" : "oauth_failed";
  return NextResponse.redirect(new URL(`/login?error=${reason}`, origin));
}
