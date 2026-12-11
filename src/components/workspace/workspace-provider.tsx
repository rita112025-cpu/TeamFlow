// =============================================================================
// WorkspaceProvider / useWorkspace
// -----------------------------------------------------------------------------
// Workspace 版型（Server Component）查好的資料透過這個 Context 傳給所有
// Client Component：目前 workspace、我的角色、我加入的所有 workspace、登入者資料。
// 頁面不需要再各自查詢這些基本資訊。
// =============================================================================
"use client";

import { createContext, useContext, useMemo } from "react";

import { can, type WorkspaceAction, type WorkspaceRole } from "@/lib/permissions";
import type { Enums } from "@/types/database";

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  logo_url: string | null;
}

export interface CurrentWorkspace extends WorkspaceSummary {
  plan: Enums<"plan_tier">;
  owner_id: string;
}

export interface WorkspaceViewer {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
}

export interface WorkspaceContextValue {
  workspace: CurrentWorkspace;
  role: WorkspaceRole;
  user: WorkspaceViewer;
  /** 登入者加入的所有 workspace（切換器使用） */
  workspaces: WorkspaceSummary[];
  /** 依角色判斷能否執行某操作 */
  can: (action: WorkspaceAction) => boolean;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

type ProviderProps = Omit<WorkspaceContextValue, "can"> & { children: React.ReactNode };

export function WorkspaceProvider({ workspace, role, user, workspaces, children }: ProviderProps) {
  const value = useMemo<WorkspaceContextValue>(
    () => ({ workspace, role, user, workspaces, can: (action) => can(role, action) }),
    [workspace, role, user, workspaces],
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceContextValue {
  const context = useContext(WorkspaceContext);
  if (!context) throw new Error("useWorkspace 必須在 WorkspaceProvider 內使用");
  return context;
}
