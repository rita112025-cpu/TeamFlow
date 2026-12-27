// =============================================================================
// 使用者偏好 Server Actions
// setLocale：切換語系 → 寫 cookie（立即生效）+ 已登入時同步到 profiles.locale（跨裝置）
// =============================================================================
"use server";

import { cookies } from "next/headers";

import { fail, ok, type ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { LOCALE_COOKIE, isLocale } from "@/i18n/config";

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

export async function setLocale(locale: string): Promise<ActionResult> {
  if (!isLocale(locale)) return fail("errors.invalidInput");

  (await cookies()).set(LOCALE_COOKIE, locale, { path: "/", maxAge: ONE_YEAR_SECONDS, sameSite: "lax" });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    const { error } = await supabase.from("profiles").update({ locale }).eq("id", user.id);
    if (error) console.error("同步語系到 profile 失敗", error.message);
  }

  return ok();
}
