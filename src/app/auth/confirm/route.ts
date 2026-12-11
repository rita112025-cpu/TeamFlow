// =============================================================================
// GET /auth/confirm
// -----------------------------------------------------------------------------
// 搭配 supabase/templates 的自訂信件範本使用：連結帶 token_hash 與 type，
// 在伺服器端 verifyOtp 後建立 session。
// 相較 PKCE（/auth/callback），這種方式在「手機收信、電腦註冊」等跨裝置情境也能成功。
// =============================================================================
import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";

import { resolveNextPath } from "@/lib/redirect";
import { createClient } from "@/lib/supabase/server";

const ALLOWED_TYPES: EmailOtpType[] = ["email", "signup", "recovery", "email_change", "invite", "magiclink"];

function isEmailOtpType(value: string | null): value is EmailOtpType {
  return !!value && (ALLOWED_TYPES as string[]).includes(value);
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  // 重設密碼沒帶 next 時，預設進設定新密碼頁
  const fallback = type === "recovery" ? "/reset-password" : undefined;
  const next = resolveNextPath(searchParams.get("next"), origin, fallback);

  if (tokenHash && isEmailOtpType(type)) {
    const supabase = createClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) {
      return NextResponse.redirect(new URL(next, origin));
    }
    console.error("verifyOtp 失敗", error.message);
  }

  return NextResponse.redirect(new URL("/login?error=link_expired", origin));
}
