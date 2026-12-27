// =============================================================================
// /invite/[token] 邀請加入 Workspace
// -----------------------------------------------------------------------------
// 1. 用 get_invitation_preview RPC 讀取邀請資訊（未登入也可讀）
// 2. 依狀態顯示：
//    - 邀請不存在 / 已過期 / 已撤銷 / 已使用 → 說明畫面
//    - 未登入 → 「登入後接受」「註冊」按鈕（登入後自動回到本頁）
//    - 已登入但信箱與邀請不符 → 提示並提供切換帳號
//    - 已登入且符合 → 接受邀請按鈕
// =============================================================================
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { MailX, TimerOff, UserX } from "lucide-react";

import { AppTopBar } from "@/components/shared/app-top-bar";
import { EmptyState } from "@/components/shared/empty-state";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getInitials } from "@/lib/utils";

import { AcceptInviteButton } from "./accept-invite-button";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("invite");
  return { title: t("pageTitle") };
}

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const t = await getTranslations();
  const current = await getCurrentUser();
  const supabase = await createClient();

  const { data, error } = await supabase.rpc("get_invitation_preview", { p_token: token });
  if (error) throw new Error(error.message);
  const invitation = data?.[0];

  const invitePath = `/invite/${token}`;
  const encodedNext = encodeURIComponent(invitePath);

  let content: React.ReactNode;

  if (!invitation) {
    content = (
      <EmptyState icon={MailX} title={t("errors.invitationNotFound")} description={t("invite.askForNewLink")} />
    );
  } else if (invitation.status !== "valid") {
    const statusKey = {
      expired: "errors.invitationExpired",
      revoked: "errors.invitationRevoked",
      used: "errors.invitationUsed",
    }[invitation.status];
    content = <EmptyState icon={TimerOff} title={t(statusKey)} description={t("invite.askForNewLink")} />;
  } else {
    const emailMismatch =
      !!current && !!invitation.email && invitation.email.toLowerCase() !== current.email.toLowerCase();

    content = (
      <div className="rounded-lg border bg-card p-6 text-center shadow-sm sm:p-8">
        {/* Workspace 標誌：有 logo 顯示圖片，否則顯示縮寫 */}
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center overflow-hidden rounded-xl border bg-muted text-lg font-semibold">
          {invitation.workspace_logo ? (
            // eslint-disable-next-line @next/next/no-img-element -- logo 網址來自使用者上傳，尺寸不固定
            <img src={invitation.workspace_logo} alt="" className="h-full w-full object-cover" />
          ) : (
            getInitials(invitation.workspace_name)
          )}
        </div>

        <h1 className="text-xl font-semibold tracking-tight">
          {t("invite.title", { workspace: invitation.workspace_name })}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {t("invite.invitedBy", { name: invitation.inviter_name ?? "TeamFlow" })}
        </p>
        <Badge variant="secondary" className="mt-3">
          {t(`roles.${invitation.role}`)}
        </Badge>

        {invitation.email && (
          <p className="mt-4 text-xs text-muted-foreground">{t("invite.emailOnly", { email: invitation.email })}</p>
        )}

        <div className="mt-6 space-y-3">
          {!current && (
            <>
              <Button className="w-full" asChild>
                <Link href={`/login?next=${encodedNext}`}>{t("invite.loginToAccept")}</Link>
              </Button>
              <Button variant="outline" className="w-full" asChild>
                <Link href={`/signup?next=${encodedNext}`}>{t("invite.signupToAccept")}</Link>
              </Button>
            </>
          )}

          {current && (
            <>
              {emailMismatch && (
                <Alert variant="destructive" className="text-left">
                  <UserX />
                  <p>{t("errors.invitationEmailMismatch")}</p>
                </Alert>
              )}
              <AcceptInviteButton token={token} disabled={emailMismatch} />
              <p className="text-xs text-muted-foreground">{t("invite.signedInAs", { email: current.email })}</p>
              {/* 切換帳號：登出後到登入頁，登入完回到本邀請頁 */}
              <form action="/auth/signout" method="post">
                <input type="hidden" name="next" value={invitePath} />
                <Button type="submit" variant="link" size="sm">
                  {t("invite.switchAccount")}
                </Button>
              </form>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col bg-muted/20">
      <AppTopBar user={current} />
      <main className="flex flex-1 items-start justify-center px-4 pb-16 pt-10 sm:items-center sm:pt-0">
        <div className="w-full max-w-sm">{content}</div>
      </main>
    </div>
  );
}
