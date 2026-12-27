// =============================================================================
// /reset-password 設定新密碼
// 使用者從重設密碼信件連結進來時，/auth/callback 或 /auth/confirm 已建立暫時 session。
// 沒有 session（連結過期或直接打網址）→ 顯示「連結已失效」並引導重新申請。
// =============================================================================
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { LinkIcon } from "lucide-react";

import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";

import { ResetPasswordForm } from "./reset-password-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth");
  return { title: t("resetTitle") };
}

export default async function ResetPasswordPage() {
  const t = await getTranslations();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return (
      <EmptyState
        icon={LinkIcon}
        title={t("auth.resetLinkInvalid")}
        description={t("errors.linkExpired")}
        action={
          <Button asChild>
            <Link href="/forgot-password">{t("auth.requestNewLink")}</Link>
          </Button>
        }
      />
    );
  }

  return <ResetPasswordForm email={user.email ?? ""} />;
}
