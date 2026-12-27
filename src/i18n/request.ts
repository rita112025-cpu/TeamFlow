// =============================================================================
// next-intl 請求層設定
// 每個請求決定語系並載入對應的翻譯檔（messages/*.json），
// Server Component 用 getTranslations()，Client Component 用 useTranslations()。
// =============================================================================
import { cookies, headers } from "next/headers";
import { getRequestConfig } from "next-intl/server";

import { LOCALE_COOKIE, isLocale, matchAcceptLanguage, type Locale } from "./config";

export default getRequestConfig(async () => {
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);
  const cookieLocale = cookieStore.get(LOCALE_COOKIE)?.value;
  const locale: Locale = isLocale(cookieLocale) ? cookieLocale : matchAcceptLanguage(headerStore.get("accept-language"));

  return {
    locale,
    messages: (await import(`../../messages/${locale}.json`)).default,
    // 統一時區，避免伺服器與瀏覽器渲染日期不一致造成 hydration 警告
    timeZone: "Asia/Taipei",
  };
});
