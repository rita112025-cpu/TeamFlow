// =============================================================================
// TanStack Query 的 queryKey 集中管理
// 統一格式方便 invalidate：例如 invalidateQueries({ queryKey: queryKeys.members(wsId) })
// 之後 Realtime 收到變更時也用這裡的 key 更新快取。
// =============================================================================
export const queryKeys = {
  members: (workspaceId: string) => ["workspace", workspaceId, "members"] as const,
  invitations: (workspaceId: string) => ["workspace", workspaceId, "invitations"] as const,
  subscription: (workspaceId: string) => ["workspace", workspaceId, "subscription"] as const,
  usage: (workspaceId: string) => ["workspace", workspaceId, "usage"] as const,
  projects: (workspaceId: string) => ["workspace", workspaceId, "projects"] as const,
  projectProgress: (workspaceId: string) => ["workspace", workspaceId, "project-progress"] as const,
  labels: (workspaceId: string) => ["workspace", workspaceId, "labels"] as const,
  project: (projectId: string) => ["project", projectId] as const,
  statuses: (projectId: string) => ["project", projectId, "statuses"] as const,
  /** 專案內所有任務（含子任務）；四種視圖共用同一份快取，因此永遠同步 */
  tasks: (projectId: string) => ["project", projectId, "tasks"] as const,
  comments: (taskId: string) => ["task", taskId, "comments"] as const,
  attachments: (taskId: string) => ["task", taskId, "attachments"] as const,
  taskActivity: (taskId: string) => ["task", taskId, "activity"] as const,
  notifications: (workspaceId: string) => ["workspace", workspaceId, "notifications"] as const,
  unreadCount: (workspaceId: string) => ["workspace", workspaceId, "notifications-unread"] as const,
  /** Activity Feed；projectId 為 null 代表全部專案 */
  activityFeed: (workspaceId: string, projectId: string | null) =>
    ["workspace", workspaceId, "activity-feed", projectId ?? "all"] as const,
  docs: (workspaceId: string) => ["workspace", workspaceId, "docs"] as const,
  doc: (docId: string) => ["doc", docId] as const,
  /** 文件連結的任務 */
  docTasks: (docId: string) => ["doc", docId, "tasks"] as const,
  /** 連結到某任務的文件 */
  taskDocs: (taskId: string) => ["task", taskId, "docs"] as const,
};
