// =============================================================================
// 登入後導向的安全處理
// -----------------------------------------------------------------------------
// ?next= 參數來自網址，可被任意竄改；必須確認是「本站」路徑才能導向，
// 否則會變成 Open Redirect 漏洞（例如 next=https://evil.com）。
// =============================================================================

/** 預設登入後去處：由 /onboarding 決定進入哪個 workspace */
export const DEFAULT_AFTER_LOGIN = "/onboarding";

/**
 * 把 next 參數轉成安全的站內路徑。
 * - 接受相對路徑（/w/acme）或同源完整網址（http://localhost:3000/w/acme）
 * - 指向 /auth/callback 的網址會再解開一層，取出它的 next（Email 驗證連結會這樣包）
 * - 其他網域、無法解析的值一律回傳 fallback
 */
export function resolveNextPath(
  raw: string | null | undefined,
  origin: string,
  fallback: string = DEFAULT_AFTER_LOGIN,
): string {
  if (!raw) return fallback;

  let url: URL;
  try {
    // 以 origin 為基準解析：「//evil.com」與「/\evil.com」都會被解析成其他主機而被擋下
    url = new URL(raw, origin);
  } catch {
    return fallback;
  }

  if (url.origin !== new URL(origin).origin) return fallback;

  if (url.pathname === "/auth/callback") {
    return resolveNextPath(url.searchParams.get("next"), origin, fallback);
  }

  return `${url.pathname}${url.search}`;
}

/** 組出「登入頁 + 登入後回到某頁」的網址 */
export function loginUrl(nextPath?: string): string {
  return nextPath ? `/login?next=${encodeURIComponent(nextPath)}` : "/login";
}
