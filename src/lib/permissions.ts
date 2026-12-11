// =============================================================================
// 角色權限（前端版）
// -----------------------------------------------------------------------------
// 真正的權限由資料庫 RLS 強制（supabase/migrations/...03_rls_policies.sql），
// 這裡只負責「畫面上該不該顯示這個按鈕」，兩邊規則必須保持一致。
// 對照表見 docs/DATABASE.md §4。
// =============================================================================
import type { Enums } from "@/types/database";

export type WorkspaceRole = Enums<"workspace_role">;

/** 角色等級：數字越大權限越高 */
const ROLE_RANK: Record<WorkspaceRole, number> = {
  owner: 4,
  admin: 3,
  member: 2,
  viewer: 1,
};

/** 由高到低排列，用於選單顯示 */
export const ROLES: WorkspaceRole[] = ["owner", "admin", "member", "viewer"];

/** 邀請 / 改角色時可指派的角色（owner 只能透過「轉移擁有權」產生） */
export const ASSIGNABLE_ROLES: WorkspaceRole[] = ["admin", "member", "viewer"];

/** 角色是否至少為 min */
export function hasRole(role: WorkspaceRole | null | undefined, min: WorkspaceRole): boolean {
  return !!role && ROLE_RANK[role] >= ROLE_RANK[min];
}

/** 各操作需要的最低角色 */
const ACTION_MIN_ROLE = {
  /** 建立 / 編輯任務、留言、上傳附件、編輯文件 */
  editContent: "member",
  /** 修改 workspace 名稱、網址、Logo */
  manageWorkspace: "admin",
  /** 邀請、改角色、移除成員 */
  manageMembers: "admin",
  /** 建立 / 封存 / 刪除專案、管理看板欄位與標籤 */
  manageProjects: "admin",
  /** 查看帳單 */
  viewBilling: "admin",
  /** 升級 / 降級 / 取消訂閱 */
  manageBilling: "owner",
  /** 刪除 workspace、轉移擁有權 */
  ownWorkspace: "owner",
} as const satisfies Record<string, WorkspaceRole>;

export type WorkspaceAction = keyof typeof ACTION_MIN_ROLE;

export function can(role: WorkspaceRole | null | undefined, action: WorkspaceAction): boolean {
  return hasRole(role, ACTION_MIN_ROLE[action]);
}

/** actor 能否修改 / 移除 target 這位成員（owner 那一列任何人都不能動） */
export function canManageMember(actorRole: WorkspaceRole, targetRole: WorkspaceRole): boolean {
  return can(actorRole, "manageMembers") && targetRole !== "owner";
}
