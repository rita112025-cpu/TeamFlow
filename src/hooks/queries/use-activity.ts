// =============================================================================
// Activity Feed 的資料存取
// -----------------------------------------------------------------------------
// activities 只由資料庫 trigger 寫入，前端唯讀。以 id（遞增）做游標分頁，
// 新紀錄透過 Realtime INSERT 通知，收到後重新抓取第一頁。
// =============================================================================
"use client";

import { useEffect } from "react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";

import { throwIfError } from "@/lib/app-error";
import { queryKeys } from "@/lib/query-keys";
import { createClient } from "@/lib/supabase/client";
import type { Tables } from "@/types/database";

type ProfileLite = Pick<Tables<"profiles">, "id" | "full_name" | "email" | "avatar_url">;

export type FeedActivity = Tables<"activities"> & { actor: ProfileLite | null };

const COLUMNS = "*, actor:profiles!activities_actor_id_fkey(id, full_name, email, avatar_url)";

export function useActivityFeed(workspaceId: string, projectId: string | null, pageSize = 30) {
  return useInfiniteQuery({
    queryKey: queryKeys.activityFeed(workspaceId, projectId),
    initialPageParam: null as number | null,
    queryFn: async ({ pageParam }): Promise<FeedActivity[]> => {
      let query = createClient()
        .from("activities")
        .select(COLUMNS)
        .eq("workspace_id", workspaceId)
        .order("id", { ascending: false })
        .limit(pageSize);
      if (projectId) query = query.eq("project_id", projectId);
      if (pageParam !== null) query = query.lt("id", pageParam);
      const { data, error } = await query;
      throwIfError(error);
      return (data ?? []) as unknown as FeedActivity[];
    },
    getNextPageParam: (lastPage) => (lastPage.length === pageSize ? lastPage[lastPage.length - 1]?.id : undefined),
  });
}

/** 有新的活動紀錄時，重新抓取 Feed */
export function useActivityRealtime(workspaceId: string): void {
  const queryClient = useQueryClient();

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`activity:${workspaceId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "activities", filter: `workspace_id=eq.${workspaceId}` },
        () => {
          void queryClient.invalidateQueries({
            queryKey: ["workspace", workspaceId, "activity-feed"],
          });
        },
      )
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") console.warn(`活動紀錄連線異常：${status}`);
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [workspaceId, queryClient]);
}
