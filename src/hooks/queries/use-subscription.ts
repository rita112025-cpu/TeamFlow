// =============================================================================
// 訂閱狀態查詢（Admin 以上可讀，RLS 限制）
// 用於「刪除 workspace 前必須先取消付費訂閱」的檢查與帳單頁。
// =============================================================================
"use client";

import { useQuery } from "@tanstack/react-query";

import { AppError, throwIfError } from "@/lib/app-error";
import { queryKeys } from "@/lib/query-keys";
import { createClient } from "@/lib/supabase/client";
import type { Tables } from "@/types/database";

export type Subscription = Tables<"subscriptions">;

export function useSubscription(workspaceId: string, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.subscription(workspaceId),
    enabled,
    queryFn: async (): Promise<Subscription | null> => {
      const { data, error } = await createClient()
        .from("subscriptions")
        .select("*")
        .eq("workspace_id", workspaceId)
        .maybeSingle();
      throwIfError(error);
      return data;
    },
  });
}

export interface WorkspaceUsage {
  activeProjects: number;
  members: number;
  pendingInvitations: number;
  storageBytes: number;
}

/** 用量（與上限 trigger 相同的計數規則；Admin 以上） */
export function useWorkspaceUsage(workspaceId: string, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.usage(workspaceId),
    enabled,
    queryFn: async (): Promise<WorkspaceUsage> => {
      const { data, error } = await createClient().rpc("workspace_usage", { p_workspace_id: workspaceId });
      throwIfError(error);
      const row = data?.[0];
      if (!row) throw new AppError("errors.unknown");
      return {
        activeProjects: row.active_projects,
        members: row.members,
        pendingInvitations: row.pending_invitations,
        storageBytes: Number(row.storage_bytes),
      };
    },
  });
}

/** 是否有仍在計費中的付費訂閱（刪除 workspace 前需先取消） */
export function hasActivePaidSubscription(subscription: Subscription | null | undefined): boolean {
  if (!subscription || subscription.plan === "free") return false;
  if (subscription.cancel_at_period_end) return false;
  return ["active", "trialing", "past_due", "unpaid"].includes(subscription.status);
}
