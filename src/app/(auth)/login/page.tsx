// =============================================================================
// /login 登入頁
// searchParams：
//   next  - 登入後要回到的頁面（例如邀請連結）
//   error - 從 /auth/callback、/auth/confirm、/auth/signout 帶來的錯誤代碼
// =============================================================================
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { LoginForm } from "./login-form";

/** 網址上允許的錯誤代碼 → i18n key（其餘值一律忽略，避免任意文字注入畫面） */
const URL_ERRORS: Record<string, string> = {
  account_disabled: "errors.accountDisabled",
  link_expired: "errors.linkExpired",
  oauth_failed: "errors.oauthFailed",
};

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth");
  return { title: t("loginTitle") };
}

interface LoginPageProps {
  searchParams: Promise<{ next?: string; error?: string }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const { next, error } = await searchParams;
  const urlError = error ? URL_ERRORS[error] : undefined;
  return <LoginForm next={next} urlError={urlError} />;
}
