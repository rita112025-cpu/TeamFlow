// =============================================================================
// TanStack Query 的 queryKey 集中管理
// 統一格式方便 invalidate：例如 invalidateQueries({ queryKey: queryKeys.members(wsId) })
// 之後 Realtime 收到變更時也用這裡的 key 更新快取。
// =============================================================================
export const queryKeys = {
  members: (workspaceId: string) => ["workspace", workspaceId, "members"] as const,
  invitations: (workspaceId: string) => ["workspace", workspaceId, "invitations"] as const,
  subscription: (workspaceId: string) => ["workspace", workspaceId, "subscription"] as const,
};
