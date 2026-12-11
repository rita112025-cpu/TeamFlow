// =============================================================================
// 成員與邀請的資料存取（TanStack Query + Supabase 瀏覽器端 client）
// -----------------------------------------------------------------------------
// 讀取：useMembers、useInvitations
// 寫入：useUpdateMemberRole、useRemoveMember、useCreateInvitation、useRevokeInvitation
// 權限由 RLS 強制；寫入失敗時拋出 AppError（含 i18n key）。
// =============================================================================
"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { assertAffected, throwIfError } from "@/lib/app-error";
import type { WorkspaceRole } from "@/lib/permissions";
import { queryKeys } from "@/lib/query-keys";
import { createClient } from "@/lib/supabase/client";
import type { Tables } from "@/types/database";

export interface MemberWithProfile {
  user_id: string;
  role: WorkspaceRole;
  joined_at: string;
  profile: Pick<Tables<"profiles">, "id" | "full_name" | "email" | "avatar_url"> | null;
}

export type Invitation = Pick<
  Tables<"workspace_invitations">,
  "id" | "email" | "role" | "token" | "expires_at" | "accepted_at" | "revoked_at" | "created_at"
>;

const INVITATION_COLUMNS = "id, email, role, token, expires_at, accepted_at, revoked_at, created_at";

/** Workspace 所有成員（含 profile），依加入時間排序 */
export function useMembers(workspaceId: string) {
  return useQuery({
    queryKey: queryKeys.members(workspaceId),
    queryFn: async (): Promise<MemberWithProfile[]> => {
      const { data, error } = await createClient()
        .from("workspace_members")
        .select("user_id, role, joined_at, profile:profiles!workspace_members_user_id_fkey(id, full_name, email, avatar_url)")
        .eq("workspace_id", workspaceId)
        .order("joined_at", { ascending: true });
      throwIfError(error);
      return data ?? [];
    },
  });
}

/**
 * 尚未使用、未撤銷、未過期的邀請（僅 Admin 以上能讀，enabled 由呼叫端依角色決定）
 */
export function useInvitations(workspaceId: string, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.invitations(workspaceId),
    enabled,
    queryFn: async (): Promise<Invitation[]> => {
      const { data, error } = await createClient()
        .from("workspace_invitations")
        .select(INVITATION_COLUMNS)
        .eq("workspace_id", workspaceId)
        .is("accepted_at", null)
        .is("revoked_at", null)
        .gt("expires_at", new Date().toISOString())
        .order("created_at", { ascending: false });
      throwIfError(error);
      return data ?? [];
    },
  });
}

/** 修改成員角色 */
export function useUpdateMemberRole(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ userId, role }: { userId: string; role: WorkspaceRole }): Promise<void> => {
      const { data, error } = await createClient()
        .from("workspace_members")
        .update({ role })
        .eq("workspace_id", workspaceId)
        .eq("user_id", userId)
        .select("user_id");
      throwIfError(error);
      assertAffected(data);
    },
    // 樂觀更新：立即反映在畫面上，失敗時還原
    onMutate: async ({ userId, role }) => {
      const key = queryKeys.members(workspaceId);
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<MemberWithProfile[]>(key);
      queryClient.setQueryData<MemberWithProfile[]>(key, (members) =>
        members?.map((member) => (member.user_id === userId ? { ...member, role } : member)),
      );
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) queryClient.setQueryData(queryKeys.members(workspaceId), context.previous);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.members(workspaceId) }),
  });
}

/** 移除成員（也用於自己離開 workspace） */
export function useRemoveMember(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (userId: string): Promise<void> => {
      const { data, error } = await createClient()
        .from("workspace_members")
        .delete()
        .eq("workspace_id", workspaceId)
        .eq("user_id", userId)
        .select("user_id");
      throwIfError(error);
      assertAffected(data);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.members(workspaceId) }),
  });
}

/** 建立邀請；email 為 null 時是「任何人可用的連結」 */
export function useCreateInvitation(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ email, role }: { email: string | null; role: WorkspaceRole }): Promise<Invitation> => {
      const { data, error } = await createClient()
        .from("workspace_invitations")
        .insert({ workspace_id: workspaceId, email, role })
        .select(INVITATION_COLUMNS)
        .single();
      throwIfError(error);
      return data as Invitation;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.invitations(workspaceId) }),
  });
}

/** 撤銷邀請（保留紀錄，只標記 revoked_at） */
export function useRevokeInvitation(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (invitationId: string): Promise<void> => {
      const { data, error } = await createClient()
        .from("workspace_invitations")
        .update({ revoked_at: new Date().toISOString() })
        .eq("id", invitationId)
        .select("id");
      throwIfError(error);
      assertAffected(data);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.invitations(workspaceId) }),
  });
}

/** 邀請連結的完整網址（伺服器渲染階段沒有 window，回傳相對路徑） */
export function invitationUrl(token: string): string {
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  return `${origin}/invite/${token}`;
}
