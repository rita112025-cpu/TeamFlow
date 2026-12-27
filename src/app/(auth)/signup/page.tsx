// =============================================================================
// /signup 註冊頁
// searchParams.next：驗證信箱後要前往的頁面（例如邀請連結）
// =============================================================================
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { SignupForm } from "./signup-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth");
  return { title: t("signupTitle") };
}

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return <SignupForm next={next} />;
}
