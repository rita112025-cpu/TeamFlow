// =============================================================================
// DangerZone：不可復原或影響重大的操作
// -----------------------------------------------------------------------------
// - 離開 workspace（非 owner）
// - 轉移擁有權（owner）：選一位成員成為新 owner，自己降為 admin
// - 刪除 workspace（owner）：有付費訂閱時必須先取消；需輸入名稱確認
// =============================================================================
"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import { useMembers, useRemoveMember } from "@/hooks/queries/use-members";
import { hasActivePaidSubscription, useSubscription } from "@/hooks/queries/use-subscription";
import { mapDbError } from "@/lib/action-result";
import { assertAffected, throwIfError, toErrorKey } from "@/lib/app-error";
import { createClient } from "@/lib/supabase/client";

/** 單一危險操作列：說明 + 右側按鈕 */
function DangerRow({ title, description, action }: { title: string; description: React.ReactNode; action: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="text-sm font-medium">{title}</p>
        <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
      </div>
      <div className="shrink-0">{action}</div>
    </div>
  );
}

export function DangerZone() {
  const t = useTranslations("danger");
  const { role } = useWorkspace();
  const isOwner = role === "owner";

  return (
    <Card className="border-destructive/30">
      <CardHeader>
        <CardTitle className="text-destructive">{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent className="divide-y">
        {!isOwner && <LeaveWorkspace />}
        {isOwner && <TransferOwnership />}
        {isOwner && <DeleteWorkspace />}
      </CardContent>
    </Card>
  );
}

/** 離開 workspace */
function LeaveWorkspace() {
  const t = useTranslations();
  const router = useRouter();
  const { workspace, user } = useWorkspace();
  const removeMember = useRemoveMember(workspace.id);
  const [open, setOpen] = useState(false);

  function handleLeave(): void {
    removeMember.mutate(user.id, {
      onSuccess: () => {
        toast.success(t("danger.leftWorkspace", { workspace: workspace.name }));
        router.replace("/onboarding");
        router.refresh();
      },
      onError: (error) => toast.error(t(toErrorKey(error))),
    });
  }

  return (
    <DangerRow
      title={t("danger.leaveTitle")}
      description={t("danger.leaveDescription")}
      action={
        <AlertDialog open={open} onOpenChange={setOpen}>
          <Button variant="outline" onClick={() => setOpen(true)}>
            {t("danger.leaveButton")}
          </Button>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("danger.leaveConfirmTitle", { workspace: workspace.name })}</AlertDialogTitle>
              <AlertDialogDescription>{t("danger.leaveConfirmDescription")}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={removeMember.isPending}>{t("common.cancel")}</AlertDialogCancel>
              <Button variant="destructive" loading={removeMember.isPending} onClick={handleLeave}>
                {t("danger.leaveButton")}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      }
    />
  );
}

/** 轉移擁有權 */
function TransferOwnership() {
  const t = useTranslations();
  const router = useRouter();
  const { workspace, user } = useWorkspace();
  const { data: members, isLoading } = useMembers(workspace.id);
  const [targetId, setTargetId] = useState<string>();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);

  const candidates = (members ?? []).filter((member) => member.user_id !== user.id && member.profile);
  const target = candidates.find((member) => member.user_id === targetId);
  const targetName = target?.profile?.full_name ?? target?.profile?.email ?? "";

  async function handleTransfer(): Promise<void> {
    if (!targetId) return;
    setPending(true);
    const { error } = await createClient().rpc("transfer_workspace_ownership", {
      p_workspace_id: workspace.id,
      p_new_owner_id: targetId,
    });
    setPending(false);
    if (error) {
      toast.error(t(mapDbError(error)));
      return;
    }
    setOpen(false);
    toast.success(t("danger.transferred", { name: targetName }));
    router.refresh();
  }

  return (
    <DangerRow
      title={t("danger.transferTitle")}
      description={t("danger.transferDescription")}
      action={
        isLoading ? (
          <Skeleton className="h-9 w-56" />
        ) : (
          <div className="flex flex-col gap-2 sm:flex-row">
            <Select value={targetId} onValueChange={setTargetId} disabled={candidates.length === 0}>
              <SelectTrigger className="w-full sm:w-48" aria-label={t("danger.selectNewOwner")}>
                <SelectValue placeholder={candidates.length ? t("danger.selectNewOwner") : t("danger.noOtherMembers")} />
              </SelectTrigger>
              <SelectContent>
                {candidates.map((member) => (
                  <SelectItem key={member.user_id} value={member.user_id} description={member.profile?.email}>
                    {member.profile?.full_name ?? member.profile?.email}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <AlertDialog open={open} onOpenChange={setOpen}>
              <Button variant="outline" disabled={!targetId} onClick={() => setOpen(true)}>
                {t("danger.transferButton")}
              </Button>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>{t("danger.transferConfirmTitle", { name: targetName })}</AlertDialogTitle>
                  <AlertDialogDescription>{t("danger.transferConfirmDescription")}</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel disabled={pending}>{t("common.cancel")}</AlertDialogCancel>
                  <Button variant="destructive" loading={pending} onClick={handleTransfer}>
                    {t("danger.transferButton")}
                  </Button>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        )
      }
    />
  );
}

/** 刪除 workspace */
function DeleteWorkspace() {
  const t = useTranslations();
  const router = useRouter();
  const { workspace } = useWorkspace();
  const { data: subscription, isLoading } = useSubscription(workspace.id, true);
  const [open, setOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [pending, setPending] = useState(false);

  const blockedByBilling = hasActivePaidSubscription(subscription);
  const confirmed = confirmText.trim() === workspace.name;

  async function handleDelete(): Promise<void> {
    setPending(true);
    try {
      const { data, error } = await createClient().from("workspaces").delete().eq("id", workspace.id).select("id");
      throwIfError(error);
      assertAffected(data);
    } catch (error) {
      setPending(false);
      toast.error(t(toErrorKey(error)));
      return;
    }
    toast.success(t("danger.deleted", { workspace: workspace.name }));
    router.replace("/onboarding");
    router.refresh();
  }

  return (
    <DangerRow
      title={t("danger.deleteTitle")}
      description={
        blockedByBilling ? (
          <>
            {t("danger.deleteBlockedByBilling")}{" "}
            <Link href={`/w/${workspace.slug}/settings/billing`} className="font-medium text-foreground underline underline-offset-2">
              {t("danger.goToBilling")}
            </Link>
          </>
        ) : (
          t("danger.deleteDescription")
        )
      }
      action={
        <AlertDialog
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            if (!next) setConfirmText("");
          }}
        >
          <Button variant="destructive" disabled={isLoading || blockedByBilling} onClick={() => setOpen(true)}>
            {t("danger.deleteButton")}
          </Button>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("danger.deleteConfirmTitle", { workspace: workspace.name })}</AlertDialogTitle>
              <AlertDialogDescription>{t("danger.deleteConfirmDescription")}</AlertDialogDescription>
            </AlertDialogHeader>
            <div className="grid gap-1.5">
              <Label htmlFor="delete-confirm">{t("danger.typeToConfirm", { workspace: workspace.name })}</Label>
              <Input
                id="delete-confirm"
                value={confirmText}
                onChange={(event) => setConfirmText(event.target.value)}
                autoComplete="off"
              />
            </div>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={pending}>{t("common.cancel")}</AlertDialogCancel>
              <Button variant="destructive" disabled={!confirmed} loading={pending} onClick={handleDelete}>
                {t("danger.deleteButton")}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      }
    />
  );
}
