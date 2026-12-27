// =============================================================================
// 伺服器端身分工具
// -----------------------------------------------------------------------------
// getCurrentUser：取得登入者 + profile（同一個請求內用 React cache 只查一次）
// requireUser：頁面需要登入時呼叫；未登入導向登入頁、被停用強制登出
// =============================================================================
import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";

import { getPublicEnv } from "@/lib/env";
import { loginUrl } from "@/lib/redirect";
import { createClient } from "@/lib/supabase/server";
import type { Database, Tables } from "@/types/database";

export interface CurrentUser {
  id: string;
  email: string;
  profile: Tables<"profiles">;
}

export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: profile, error } = await supabase.from("profiles").select("*").eq("id", user.id).single();
  if (error || !profile) {
    console.error("讀取 profile 失敗", error);
    return null;
  }

  return { id: user.id, email: user.email ?? profile.email, profile };
});

/**
 * 要求登入。被停用的帳號導向 /auth/signout 清除 session，
 * 否則 middleware 會因為 cookie 仍在而把他從登入頁導回來，形成迴圈。
 */
export async function requireUser(nextPath?: string): Promise<CurrentUser> {
  const current = await getCurrentUser();
  if (!current) redirect(loginUrl(nextPath));
  if (current.profile.is_disabled) redirect("/auth/signout?reason=account_disabled");
  return current;
}

/** 指定使用者是否被平台管理員停用 */
export async function isUserDisabled(supabase: SupabaseClient<Database>, userId: string): Promise<boolean> {
  const { data } = await supabase.from("profiles").select("is_disabled").eq("id", userId).single();
  return data?.is_disabled ?? false;
}

/**
 * 取得網站網址，用於 Email 連結與 OAuth 回跳。
 * 優先使用請求的 Origin（Vercel Preview 網址也正確），沒有才用環境變數。
 */
export async function getSiteUrl(): Promise<string> {
  const origin = (await headers()).get("origin");
  return origin ?? getPublicEnv().NEXT_PUBLIC_SITE_URL;
}
