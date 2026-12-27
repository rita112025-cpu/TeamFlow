// =============================================================================
// Auth Server Actions
// -----------------------------------------------------------------------------
// 登入、註冊、Google OAuth、重寄驗證信、忘記密碼、設定新密碼。
// 每個 action 都在伺服器端用 zod 再驗證一次（前端驗證可被繞過）。
//
// Email 連結的回跳網址一律包成 /auth/callback?next=...：
//   - 使用 Supabase 預設信件範本（PKCE）時，/auth/callback 用 code 換 session
//   - 使用 supabase/templates 的自訂範本時，/auth/confirm 驗證 token_hash 後再解開 next
// =============================================================================
"use server";

import { redirect } from "next/navigation";

import { fail, mapAuthError, ok, type ActionResult } from "@/lib/action-result";
import { getSiteUrl, isUserDisabled } from "@/lib/auth";
import { resolveNextPath } from "@/lib/redirect";
import { createClient } from "@/lib/supabase/server";
import {
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
  signupSchema,
  type ForgotPasswordInput,
  type LoginInput,
  type ResetPasswordInput,
  type SignupInput,
} from "@/lib/validations/auth";

/** 組出 Email / OAuth 的回跳網址 */
function callbackUrl(siteUrl: string, nextPath: string): string {
  return `${siteUrl}/auth/callback?next=${encodeURIComponent(nextPath)}`;
}

/** Email + 密碼登入；成功直接導向 next（不會 return） */
export async function signInWithPassword(input: LoginInput, next?: string): Promise<ActionResult> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) return fail("errors.invalidInput");

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return fail(mapAuthError(error));

  if (await isUserDisabled(supabase, data.user.id)) {
    await supabase.auth.signOut({ scope: "local" });
    return fail("errors.accountDisabled");
  }

  const siteUrl = await getSiteUrl();
  redirect(resolveNextPath(next, siteUrl));
}

/** 註冊：寄出驗證信，前端顯示「請收信」畫面 */
export async function signUpWithPassword(input: SignupInput, next?: string): Promise<ActionResult> {
  const parsed = signupSchema.safeParse(input);
  if (!parsed.success) return fail("errors.invalidInput");

  const siteUrl = await getSiteUrl();
  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      // handle_new_user trigger 會把 full_name 寫進 profiles
      data: { full_name: parsed.data.fullName },
      emailRedirectTo: callbackUrl(siteUrl, resolveNextPath(next, siteUrl)),
    },
  });

  // 註：信箱已被註冊時 Supabase 也回傳成功（防止帳號列舉），因此一律顯示「請收信」
  if (error) return fail(mapAuthError(error));
  return ok();
}

/** 重寄註冊驗證信 */
export async function resendConfirmation(email: string, next?: string): Promise<ActionResult> {
  const parsed = forgotPasswordSchema.safeParse({ email });
  if (!parsed.success) return fail("validation.emailInvalid");

  const siteUrl = await getSiteUrl();
  const supabase = await createClient();
  const { error } = await supabase.auth.resend({
    type: "signup",
    email: parsed.data.email,
    options: { emailRedirectTo: callbackUrl(siteUrl, resolveNextPath(next, siteUrl)) },
  });

  if (error) return fail(mapAuthError(error));
  return ok();
}

/** 取得 Google OAuth 授權網址，由前端導向 */
export async function getGoogleSignInUrl(next?: string): Promise<ActionResult<{ url: string }>> {
  const siteUrl = await getSiteUrl();
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: callbackUrl(siteUrl, resolveNextPath(next, siteUrl)),
      // 每次都讓使用者選帳號，方便切換 Google 帳號
      queryParams: { prompt: "select_account" },
    },
  });

  if (error || !data.url) return fail("errors.oauthFailed");
  return ok({ url: data.url });
}

/** 忘記密碼：寄出重設密碼信。不論信箱是否存在都回傳成功，避免帳號列舉 */
export async function requestPasswordReset(input: ForgotPasswordInput): Promise<ActionResult> {
  const parsed = forgotPasswordSchema.safeParse(input);
  if (!parsed.success) return fail("validation.emailInvalid");

  const siteUrl = await getSiteUrl();
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: callbackUrl(siteUrl, "/reset-password"),
  });

  if (error && mapAuthError(error) === "errors.rateLimited") return fail("errors.rateLimited");
  return ok();
}

/** 設定新密碼（使用者已透過重設信件連結取得暫時 session） */
export async function updatePassword(input: ResetPasswordInput): Promise<ActionResult> {
  const parsed = resetPasswordSchema.safeParse(input);
  if (!parsed.success) return fail("errors.invalidInput");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return fail("errors.linkExpired");

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return fail(mapAuthError(error));
  return ok();
}
