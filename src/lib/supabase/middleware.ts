// =============================================================================
// Middleware 用的 Session 刷新與路由保護
// -----------------------------------------------------------------------------
// 每個請求都會：
//   1. 用 cookie 建立 Supabase client，呼叫 getUser() 驗證並刷新 access token
//   2. 把新的 cookie 同時寫到 request（給後續 Server Component）與 response（給瀏覽器）
//   3. 依路由規則導向：未登入不能進 App 區、已登入不需再看登入頁
//
// 注意：getUser() 會向 Supabase Auth 伺服器驗證 token，不可改用 getSession()
// （getSession 只讀 cookie，可被偽造）。
// =============================================================================
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { getPublicEnv } from "@/lib/env";
import { resolveNextPath } from "@/lib/redirect";
import type { Database } from "@/types/database";

/** 需要登入才能進入的路徑前綴 */
const PROTECTED_PREFIXES = ["/w", "/onboarding", "/settings", "/admin"];

/** 已登入就不該再看到的頁面（直接導回 App） */
const AUTH_PAGES = ["/login", "/signup", "/forgot-password"];

export async function updateSession(request: NextRequest): Promise<NextResponse> {
  const env = getPublicEnv();
  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname, search } = request.nextUrl;
  const isProtected = PROTECTED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  const isAuthPage = AUTH_PAGES.includes(pathname);

  // 未登入 → 導向登入頁，並記住原本要去的地方（登入後跳回）
  if (!user && isProtected) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("next", `${pathname}${search}`);
    return redirectWithCookies(url, response);
  }

  // 已登入還開登入頁 → 有 next（例如邀請連結）就直接前往，否則回 App 入口（由 /onboarding 決定 workspace）
  if (user && isAuthPage) {
    const target = resolveNextPath(request.nextUrl.searchParams.get("next"), request.nextUrl.origin);
    return redirectWithCookies(new URL(target, request.nextUrl.origin), response);
  }

  return response;
}

/** 導向時要把剛刷新的 session cookie 一起帶上，否則使用者會被登出 */
function redirectWithCookies(url: URL, source: NextResponse): NextResponse {
  const redirect = NextResponse.redirect(url);
  source.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
  return redirect;
}
