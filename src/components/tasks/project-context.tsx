// =============================================================================
// ProjectContext：專案頁內所有視圖、任務詳情共用的資料與操作
// -----------------------------------------------------------------------------
// 專案頁（ProjectView）查好看板欄位、任務、標籤、成員後放進 Context，
// 各視圖只負責「怎麼呈現」，不重複查詢。
// openTask / closeTask 透過網址 ?task=<id> 控制任務詳情面板，
// 因此任務連結可以分享，瀏覽器上一頁也能關閉面板。
// =============================================================================
"use client";

import { createContext, useCallback, useContext, useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import type { MemberWithProfile } from "@/hooks/queries/use-members";
import type { Project } from "@/hooks/queries/use-projects";
import type { Label, Task, TaskStatus } from "@/hooks/queries/use-tasks";

export interface ProjectContextValue {
  project: Project;
  statuses: TaskStatus[];
  /** 專案內所有任務（含子任務） */
  tasks: Task[];
  labels: Label[];
  members: MemberWithProfile[];
  /** 可否編輯任務（Member 以上且專案未封存） */
  canEdit: boolean;
  statusById: Map<string, TaskStatus>;
  labelById: Map<string, Label>;
  memberById: Map<string, MemberWithProfile>;
  openTask: (taskId: string) => void;
  closeTask: () => void;
  /** 第一個 done 類別的欄位（勾選完成時使用） */
  doneStatus: TaskStatus | undefined;
  /** 第一個非完成欄位（取消完成時使用） */
  openStatus: TaskStatus | undefined;
}

const ProjectContext = createContext<ProjectContextValue | null>(null);

type ProviderProps = Pick<ProjectContextValue, "project" | "statuses" | "tasks" | "labels" | "members" | "canEdit"> & {
  children: React.ReactNode;
};

export function ProjectProvider({ project, statuses, tasks, labels, members, canEdit, children }: ProviderProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const setTaskParam = useCallback(
    (taskId: string | null) => {
      const params = new URLSearchParams(searchParams.toString());
      if (taskId) params.set("task", taskId);
      else params.delete("task");
      const query = params.toString();
      router.push(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [router, pathname, searchParams],
  );

  const value = useMemo<ProjectContextValue>(
    () => ({
      project,
      statuses,
      tasks,
      labels,
      members,
      canEdit,
      statusById: new Map(statuses.map((status) => [status.id, status])),
      labelById: new Map(labels.map((label) => [label.id, label])),
      memberById: new Map(members.map((member) => [member.user_id, member])),
      openTask: (taskId) => setTaskParam(taskId),
      closeTask: () => setTaskParam(null),
      doneStatus: statuses.find((status) => status.category === "done"),
      openStatus:
        statuses.find((status) => status.category === "todo") ??
        statuses.find((status) => status.category !== "done" && status.category !== "canceled"),
    }),
    [project, statuses, tasks, labels, members, canEdit, setTaskParam],
  );

  return <ProjectContext.Provider value={value}>{children}</ProjectContext.Provider>;
}

export function useProjectContext(): ProjectContextValue {
  const context = useContext(ProjectContext);
  if (!context) throw new Error("useProjectContext 必須在 ProjectProvider 內使用");
  return context;
}
