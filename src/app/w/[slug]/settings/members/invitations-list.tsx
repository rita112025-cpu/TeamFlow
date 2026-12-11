// =============================================================================
// InvitationsList：待接受的邀請（Admin 以上可見）
// 每列：對象（Email 或「任何人」）、角色、到期時間、複製連結、撤銷
// =============================================================================
"use client";

import { Link2, Mail, X } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { toast } from "sonner";

import { CopyButton } from "@/components/shared/copy-field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import { invitationUrl, useInvitations, useRevokeInvitation } from "@/hooks/queries/use-members";
import { toErrorKey } from "@/lib/app-error";

export function InvitationsList() {
  const t = useTranslations();
  const format = useFormatter();
  const { workspace } = useWorkspace();
  const { data: invitations, isLoading } = useInvitations(workspace.id, true);
  const revoke = useRevokeInvitation(workspace.id);

  function handleRevoke(id: string): void {
    revoke.mutate(id, {
      onSuccess: () => toast.success(t("members.inviteRevoked")),
      onError: (error) => toast.error(t(toErrorKey(error))),
    });
  }

  return (
    <section aria-labelledby="pending-invitations">
      <h2 id="pending-invitations" className="mb-3 text-sm font-semibold">
        {t("members.pendingInvitations")}
      </h2>

      {isLoading ? (
        <div className="space-y-2 rounded-lg border p-4">
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-2/3" />
        </div>
      ) : !invitations?.length ? (
        <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
          {t("members.noPendingInvitations")}
        </p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {invitations.map((invitation) => {
            const Icon = invitation.email ? Mail : Link2;
            return (
              <li key={invitation.id} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:flex-nowrap">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted">
                  <Icon className="h-4 w-4 text-muted-foreground" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{invitation.email ?? t("members.anyoneWithLink")}</p>
                  <p className="text-xs text-muted-foreground">
                    {t("members.expires", { time: format.relativeTime(new Date(invitation.expires_at)) })}
                  </p>
                </div>
                <Badge variant="secondary">{t(`roles.${invitation.role}`)}</Badge>
                <div className="flex items-center">
                  <CopyButton value={invitationUrl(invitation.token)} label={t("members.copyInviteLink")} />
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleRevoke(invitation.id)}
                        disabled={revoke.isPending && revoke.variables === invitation.id}
                        aria-label={t("members.revokeInvite")}
                      >
                        <X />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>{t("members.revokeInvite")}</TooltipContent>
                  </Tooltip>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
