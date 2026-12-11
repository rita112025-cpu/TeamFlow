// =============================================================================
// InviteDialog：邀請成員
// -----------------------------------------------------------------------------
// 兩種邀請方式：
//   1. 指定 Email：只有該 Email 的帳號能接受，用一次就失效
//   2. 邀請連結：任何拿到連結的人都能加入，7 天內可重複使用
// 建立後顯示連結供複製；系統不寄信，由邀請人自行傳送（Slack、Email 等）。
// =============================================================================
"use client";

import { useState } from "react";
import { Link2, Mail } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { z } from "zod";

import { CopyField } from "@/components/shared/copy-field";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import { invitationUrl, useCreateInvitation, type Invitation } from "@/hooks/queries/use-members";
import { toErrorKey } from "@/lib/app-error";
import { ASSIGNABLE_ROLES, type WorkspaceRole } from "@/lib/permissions";

type InviteMode = "email" | "link";

const emailSchema = z.string().trim().toLowerCase().email("validation.emailInvalid");

interface InviteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function InviteDialog({ open, onOpenChange }: InviteDialogProps) {
  const t = useTranslations();
  const { workspace } = useWorkspace();
  const createInvitation = useCreateInvitation(workspace.id);

  const [mode, setMode] = useState<InviteMode>("email");
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState<string>();
  const [role, setRole] = useState<WorkspaceRole>("member");
  const [created, setCreated] = useState<Invitation | null>(null);

  /** 關閉時重設，下次開啟是乾淨狀態 */
  function handleOpenChange(next: boolean): void {
    onOpenChange(next);
    if (!next) {
      setEmail("");
      setEmailError(undefined);
      setRole("member");
      setCreated(null);
      setMode("email");
    }
  }

  function handleSubmit(event: React.FormEvent): void {
    event.preventDefault();
    let targetEmail: string | null = null;

    if (mode === "email") {
      const parsed = emailSchema.safeParse(email);
      if (!parsed.success) {
        setEmailError(parsed.error.issues[0]?.message);
        return;
      }
      targetEmail = parsed.data;
    }

    setEmailError(undefined);
    createInvitation.mutate(
      { email: targetEmail, role },
      {
        onSuccess: (invitation) => setCreated(invitation),
        onError: (error) => {
          const key = toErrorKey(error);
          if (key === "errors.invitationAlreadyMember") setEmailError(key);
          else toast.error(t(key));
        },
      },
    );
  }

  const roleSelect = (
    <div className="grid gap-1.5">
      <Label htmlFor="invite-role">{t("members.role")}</Label>
      <Select value={role} onValueChange={(value) => setRole(value as WorkspaceRole)}>
        <SelectTrigger id="invite-role">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {ASSIGNABLE_ROLES.map((item) => (
            <SelectItem key={item} value={item} description={t(`roles.${item}Description`)}>
              {t(`roles.${item}`)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("members.inviteTitle", { workspace: workspace.name })}</DialogTitle>
          <DialogDescription>{t("members.inviteDescription")}</DialogDescription>
        </DialogHeader>

        {created ? (
          // ---------- 建立成功：顯示連結 ----------
          <div className="space-y-4">
            <p className="text-sm">
              {created.email
                ? t("members.inviteCreatedForEmail", { email: created.email })
                : t("members.inviteCreatedLink")}
            </p>
            <CopyField value={invitationUrl(created.token)} label={t("members.inviteLink")} />
            <p className="text-xs text-muted-foreground">{t("members.inviteExpiry")}</p>
            <DialogFooter>
              <Button variant="outline" onClick={() => setCreated(null)}>
                {t("members.inviteAnother")}
              </Button>
              <Button onClick={() => handleOpenChange(false)}>{t("common.done")}</Button>
            </DialogFooter>
          </div>
        ) : (
          // ---------- 建立邀請表單 ----------
          <form onSubmit={handleSubmit} noValidate>
            <Tabs value={mode} onValueChange={(value) => setMode(value as InviteMode)}>
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="email">
                  <Mail />
                  {t("members.byEmail")}
                </TabsTrigger>
                <TabsTrigger value="link">
                  <Link2 />
                  {t("members.byLink")}
                </TabsTrigger>
              </TabsList>

              <TabsContent value="email" className="space-y-4">
                <FormField id="invite-email" label={t("auth.email")} error={emailError}>
                  <Input
                    id="invite-email"
                    type="email"
                    autoFocus
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder={t("auth.emailPlaceholder")}
                    aria-invalid={!!emailError}
                    aria-describedby="invite-email-error"
                  />
                </FormField>
                {roleSelect}
              </TabsContent>

              <TabsContent value="link" className="space-y-4">
                <p className="text-sm text-muted-foreground">{t("members.linkDescription")}</p>
                {roleSelect}
              </TabsContent>
            </Tabs>

            <DialogFooter className="mt-6">
              <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
                {t("common.cancel")}
              </Button>
              <Button type="submit" loading={createInvitation.isPending}>
                {mode === "email" ? t("members.createEmailInvite") : t("members.createLinkInvite")}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
