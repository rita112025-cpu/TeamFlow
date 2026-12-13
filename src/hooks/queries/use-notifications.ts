// =============================================================================
// 通知的資料存取
// -----------------------------------------------------------------------------
// 通知由資料庫 trigger 建立（被指派、被 @、留言、邀請被接受、角色變更…），
// 前端只能：讀取自己的、標記已讀（只有 read_at 欄位可更新）、刪除自己的。
// 新通知透過 Realtime 即時推送（INSERT 有 RLS 過濾，filter 以 user_id 縮小範圍）。
// =============================================================================
"use client";

import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js";

import { throwIfError } from "@/lib/app-error";
import { queryKeys } from "@/lib/query-keys";
import { createClient } from "@/lib/supabase/client";
import type { Tables } from "@/types/database";

type ProfileLite = Pick<Tables<"profiles">, "id" | "full_name" | "email" | "avatar_url">;

export type NotificationItem = Tables<"notifications"> & { actor: ProfileLite | null };

const COLUMNS = "*, actor:profiles!notifications_actor_id_fkey(id, full_name, email, avatar_url)";

/** 目前 workspace 的通知（新到舊） */
export function useNotifications(workspaceId: string, limit = 50) {
  return useQuery({
    queryKey: [...queryKeys.notifications(workspaceId), limit] as const,
    queryFn: async (): Promise<NotificationItem[]> => {
      const { data, error } = await createClient()
        .from("notifications")
        .select(COLUMNS)
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false })
        .limit(limit);
      throwIfError(error);
      return (data ?? []) as unknown as NotificationItem[];
    },
  });
}

export function useUnreadCount(workspaceId: string) {
  return useQuery({
    queryKey: queryKeys.unreadCount(workspaceId),
    queryFn: async (): Promise<number> => {
      const { count, error } = await createClient()
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("workspace_id", workspaceId)
        .is("read_at", null);
      throwIfError(error);
      return count ?? 0;
    },
  });
}

function useInvalidateNotifications(workspaceId: string): () => void {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.notifications(workspaceId) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.unreadCount(workspaceId) });
  };
}

/** 標記已讀（已讀的不會被重複更新） */
export function useMarkRead(workspaceId: string) {
  const invalidate = useInvalidateNotifications(workspaceId);
  return useMutation({
    mutationFn: async (ids: string[]): Promise<void> => {
      const { error } = await createClient()
        .from("notifications")
        .update({ read_at: new Date().toISOString() })
        .in("id", ids)
        .is("read_at", null);
      throwIfError(error);
    },
    onSettled: invalidate,
  });
}

export function useMarkAllRead(workspaceId: string) {
  const invalidate = useInvalidateNotifications(workspaceId);
  return useMutation({
    mutationFn: async (): Promise<void> => {
      const { error } = await createClient()
        .from("notifications")
        .update({ read_at: new Date().toISOString() })
        .eq("workspace_id", workspaceId)
        .is("read_at", null);
      throwIfError(error);
    },
    onSettled: invalidate,
  });
}

export function useDeleteNotification(workspaceId: string) {
  const invalidate = useInvalidateNotifications(workspaceId);
  return useMutation({
    mutationFn: async (id: string): Promise<void> => {
      const { error } = await createClient().from("notifications").delete().eq("id", id);
      throwIfError(error);
    },
    onSettled: invalidate,
  });
}

/**
 * 訂閱自己的新通知：更新列表與未讀數，並呼叫 onNew（用來跳出 toast）。
 * 只處理目前 workspace 的通知；其他 workspace 的通知等切換過去時再抓。
 * （DELETE 事件不能加 filter，會收到別人的刪除事件，因此不訂閱。）
 */
export function useNotificationsRealtime(
  workspaceId: string,
  userId: string,
  onNew: (notification: Tables<"notifications">) => void,
): void {
  const queryClient = useQueryClient();

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`notifications:${workspaceId}:${userId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` },
        (payload: RealtimePostgresChangesPayload<Tables<"notifications">>) => {
          const notification = payload.new as Tables<"notifications">;
          if (notification.workspace_id !== workspaceId) return;
          void queryClient.invalidateQueries({ queryKey: queryKeys.notifications(workspaceId) });
          void queryClient.invalidateQueries({ queryKey: queryKeys.unreadCount(workspaceId) });
          onNew(notification);
        },
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` },
        () => {
          // 另一個分頁標記已讀時同步
          void queryClient.invalidateQueries({ queryKey: queryKeys.notifications(workspaceId) });
          void queryClient.invalidateQueries({ queryKey: queryKeys.unreadCount(workspaceId) });
        },
      )
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") console.warn(`通知連線異常：${status}`);
      });

    return () => {
      void supabase.removeChannel(channel);
    };
    // onNew 由呼叫端用 ref 保持穩定，不放進依賴避免重複訂閱
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId, userId, queryClient]);
}
