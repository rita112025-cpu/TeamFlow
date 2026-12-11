// =============================================================================
// MembersSettings：成員管理主畫面
// -----------------------------------------------------------------------------
// 所有人：看成員列表、搜尋、方案用量
// Admin 以上：邀請成員、改角色、移除成員（Owner 那一列不能動）、管理待接受邀請
// =============================================================================
"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, MoreHorizontal, Search, UserMinus, UserPlus, Users } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { toast } from "sonner";

import { EmptyState } from "@/components/shared/empty-state";
import { UserAvatar } from "@/components/shared/user-avatar";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import {
  useMembers,
  useRemoveMember,
  useUpdateMemberRole,
  type MemberWithProfile,
} from "@/hooks/queries/use-members";
import { toErrorKey } from "@/lib/app-error";
import { ASSIGNABLE_ROLES, canManageMember, type WorkspaceRole } from "@/lib/permissions";
import { PLANS } from "@/lib/plans";

import { InvitationsList } from "./invitations-list";
import { InviteDialog } from "./invite-dialog";
import { MembersSkeleton } from "./members-skeleton";

export function MembersSettings() {
  const t = useTranslations();
  const format = useFormatter();
  const { workspace, role, user, can } = useWorkspace();
  const { data: members, isLoading, isError, refetch } = useMembers(workspace.id);
  const updateRole = useUpdateMemberRole(workspace.id);
  const removeMember = useRemoveMember(workspace.id);

  const [query, setQuery] = useState("");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [removing, setRemoving] = useState<MemberWithProfile | null>(null);

  const canManage = can("manageMembers");
  const memberLimit = PLANS[workspace.plan].limits.members;
  const memberCount = members?.length ?? 0;
  const atLimit = memberLimit !== null && memberCount >= memberLimit;

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return members ?? [];
    return (members ?? []).filter((member) =>
      [member.profile?.full_name, member.profile?.email].some((value) => value?.toLowerCase().includes(keyword)),
    );
  }, [members, query]);

  function handleRoleChange(member: MemberWithProfile, nextRole: WorkspaceRole): void {
    updateRole.mutate(
      { userId: member.user_id, role: nextRole },
      {
        onSuccess: () => toast.success(t("members.roleUpdated")),
        onError: (error) => toast.error(t(toErrorKey(error))),
      },
    );
  }

  function handleRemove(): void {
    if (!removing) return;
    removeMember.mutate(removing.user_id, {
      onSuccess: () => {
        toast.success(t("members.removed", { name: displayName(removing) }));
        setRemoving(null);
      },
      onError: (error) => toast.error(t(toErrorKey(error))),
    });
  }

  if (isLoading) return <MembersSkeleton />;

  if (isError) {
    return (
      <EmptyState
        icon={AlertTriangle}
        title={t("errors.genericTitle")}
        description={t("errors.genericDesc")}
        action={<Button onClick={() => refetch()}>{t("common.retry")}</Button>}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* ---------- 工具列：搜尋 + 用量 + 邀請 ---------- */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("members.searchPlaceholder")}
            aria-label={t("members.searchPlaceholder")}
            className="pl-8"
          />
        </div>
        <div className="flex items-center justify-between gap-3 sm:justify-end">
          <span className="text-sm text-muted-foreground">
            {memberLimit === null
              ? t("members.countUnlimited", { count: memberCount })
              : t("members.countWithLimit", { count: memberCount, limit: memberLimit })}
          </span>
          {canManage && (
            <Button onClick={() => setInviteOpen(true)} disabled={atLimit}>
              <UserPlus />
              {t("members.invite")}
            </Button>
          )}
        </div>
      </div>

      {canManage && atLimit && (
        <Alert>
          <AlertTriangle />
          <p>{t("members.limitReached", { plan: t(`landing.plan.${workspace.plan}`) })}</p>
        </Alert>
      )}

      {/* ---------- 成員列表 ---------- */}
      {filtered.length === 0 ? (
        <EmptyState icon={Users} title={t("members.noResults")} description={t("members.noResultsDesc")} />
      ) : (
        <ul className="divide-y rounded-lg border">
          {filtered.map((member) => {
            const isSelf = member.user_id === user.id;
            const manageable = !isSelf && canManageMember(role, member.role);
            return (
              <li key={member.user_id} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:flex-nowrap">
                <UserAvatar name={displayName(member)} avatarUrl={member.profile?.avatar_url} className="h-8 w-8" />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 truncate text-sm font-medium">
                    <span className="truncate">{displayName(member)}</span>
                    {isSelf && <span className="text-xs font-normal text-muted-foreground">({t("members.you")})</span>}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">{member.profile?.email}</p>
                </div>

                <span className="hidden text-xs text-muted-foreground md:block">
                  {t("members.joined", { date: format.dateTime(new Date(member.joined_at), { dateStyle: "medium" }) })}
                </span>

                <div className="ml-11 flex items-center gap-1 sm:ml-0">
                  {manageable ? (
                    <Select
                      value={member.role}
                      onValueChange={(value) => handleRoleChange(member, value as WorkspaceRole)}
                    >
                      <SelectTrigger className="h-8 w-32" aria-label={t("members.changeRole")}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent align="end">
                        {ASSIGNABLE_ROLES.map((item) => (
                          <SelectItem key={item} value={item} description={t(`roles.${item}Description`)}>
                            {t(`roles.${item}`)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Badge variant={member.role === "owner" ? "default" : "secondary"} className="w-32 justify-center">
                      {t(`roles.${member.role}`)}
                    </Badge>
                  )}

                  {manageable ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" aria-label={t("members.actions")}>
                          <MoreHorizontal />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem destructive onSelect={() => setRemoving(member)}>
                          <UserMinus />
                          {t("members.remove")}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : (
                    // 佔位讓各列的角色欄對齊
                    canManage && <span className="w-8" aria-hidden />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* ---------- 待接受的邀請（Admin 以上） ---------- */}
      {canManage && <InvitationsList />}

      {canManage && <InviteDialog open={inviteOpen} onOpenChange={setInviteOpen} />}

      {/* ---------- 移除成員確認 ---------- */}
      <AlertDialog open={!!removing} onOpenChange={(open) => !open && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("members.removeConfirmTitle", { name: removing ? displayName(removing) : "" })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("members.removeConfirmDescription", { workspace: workspace.name })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={removeMember.isPending}>{t("common.cancel")}</AlertDialogCancel>
            <Button variant="destructive" loading={removeMember.isPending} onClick={handleRemove}>
              {t("members.remove")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** 成員顯示名稱：姓名 → Email */
function displayName(member: MemberWithProfile): string {
  return member.profile?.full_name || member.profile?.email || "—";
}
