// =============================================================================
// 訂閱狀態查詢（Admin 以上可讀，RLS 限制）
// 第 4 步用於「刪除 workspace 前必須先取消付費訂閱」的檢查；第 7 步 Billing 頁沿用。
// =============================================================================
"use client";

import { useQuery } from "@tanstack/react-query";

import { throwIfError } from "@/lib/app-error";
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

/** 是否有仍在計費中的付費訂閱（刪除 workspace 前需先取消） */
export function hasActivePaidSubscription(subscription: Subscription | null | undefined): boolean {
  if (!subscription || subscription.plan === "free") return false;
  if (subscription.cancel_at_period_end) return false;
  return ["active", "trialing", "past_due", "unpaid"].includes(subscription.status);
}
