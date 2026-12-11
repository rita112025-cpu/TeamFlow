// =============================================================================
// 多語系設定
// -----------------------------------------------------------------------------
// 採「不帶語系前綴」的路由（網址不會有 /en/...），語系存在 cookie：
//   1. 使用者在設定頁切換語言 → 寫入 NEXT_LOCALE cookie 並同步 profiles.locale
//   2. 沒有 cookie 時依瀏覽器 Accept-Language 判斷，預設繁體中文
// =============================================================================

export const locales = ["zh-TW", "en"] as const;

export type Locale = (typeof locales)[number];

export const defaultLocale: Locale = "zh-TW";

/** 存放使用者語系偏好的 cookie 名稱（next-intl 慣例） */
export const LOCALE_COOKIE = "NEXT_LOCALE";

/** 語言切換選單顯示用名稱 */
export const localeLabels: Record<Locale, string> = {
  "zh-TW": "繁體中文",
  en: "English",
};

/** 型別守衛：判斷字串是否為支援的語系 */
export function isLocale(value: string | undefined | null): value is Locale {
  return !!value && (locales as readonly string[]).includes(value);
}

/**
 * 從 Accept-Language 標頭挑出最適合的語系。
 * 例：「en-US,en;q=0.9,zh-TW;q=0.8」→ en；任何 zh 開頭 → zh-TW。
 */
export function matchAcceptLanguage(header: string | null): Locale {
  if (!header) return defaultLocale;

  const preferred = header
    .split(",")
    .map((part) => {
      const [tag = "", q] = part.trim().split(";q=");
      return { tag: tag.toLowerCase(), q: q ? Number(q) : 1 };
    })
    .sort((a, b) => b.q - a.q);

  for (const { tag } of preferred) {
    if (tag.startsWith("zh")) return "zh-TW";
    if (tag.startsWith("en")) return "en";
  }
  return defaultLocale;
}
