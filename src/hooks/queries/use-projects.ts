// =============================================================================
// 專案的資料存取（TanStack Query + Supabase 瀏覽器端 client）
// -----------------------------------------------------------------------------
// 讀取：useProjects（workspace 全部專案）、useProject（單一專案）、useProjectProgress
// 寫入：useCreateProject、useUpdateProject（含封存 / 取消封存）、useDeleteProject
// 方案上限（免費版 3 個進行中專案）由 DB trigger 擋下，錯誤轉為 errors.planLimitProjects
// =============================================================================
"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { assertAffected, throwIfError } from "@/lib/app-error";
import { queryKeys } from "@/lib/query-keys";
import { createClient } from "@/lib/supabase/client";
import type { Tables, TablesUpdate } from "@/types/database";

export type Project = Tables<"projects">;

/** 每個專案的任務進度（只算頂層任務） */
export type ProjectProgress = Record<string, { total: number; completed: number }>;

export function useProjects(workspaceId: string) {
  return useQuery({
    queryKey: queryKeys.projects(workspaceId),
    queryFn: async (): Promise<Project[]> => {
      const { data, error } = await createClient()
        .from("projects")
        .select("*")
        .eq("workspace_id", workspaceId)
        .order("position", { ascending: true })
        .order("created_at", { ascending: true });
      throwIfError(error);
      return data ?? [];
    },
  });
}

export function useProject(projectId: string, initialData?: Project) {
  return useQuery({
    queryKey: queryKeys.project(projectId),
    initialData,
    queryFn: async (): Promise<Project> => {
      const { data, error } = await createClient().from("projects").select("*").eq("id", projectId).single();
      throwIfError(error);
      return data as Project;
    },
  });
}

/** 專案進度：只取 project_id 與 completed_at 兩欄，資料量很小 */
export function useProjectProgress(workspaceId: string) {
  return useQuery({
    queryKey: queryKeys.projectProgress(workspaceId),
    queryFn: async (): Promise<ProjectProgress> => {
      const { data, error } = await createClient()
        .from("tasks")
        .select("project_id, completed_at")
        .eq("workspace_id", workspaceId)
        .is("parent_id", null);
      throwIfError(error);
      const progress: ProjectProgress = {};
      for (const task of data ?? []) {
        const entry = (progress[task.project_id] ??= { total: 0, completed: 0 });
        entry.total += 1;
        if (task.completed_at) entry.completed += 1;
      }
      return progress;
    },
  });
}

export interface ProjectInput {
  name: string;
  description: string | null;
  color: string;
  key: string;
}

export function useCreateProject(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: ProjectInput): Promise<Project> => {
      const { data, error } = await createClient()
        .from("projects")
        .insert({ workspace_id: workspaceId, ...input, position: Date.now() })
        .select("*")
        .single();
      throwIfError(error);
      return data as Project;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.projects(workspaceId) }),
  });
}

export function useUpdateProject(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: TablesUpdate<"projects"> }): Promise<Project> => {
      const { data, error } = await createClient().from("projects").update(patch).eq("id", id).select("*");
      throwIfError(error);
      return assertAffected(data)[0] as Project;
    },
    onSuccess: (project) => {
      queryClient.setQueryData(queryKeys.project(project.id), project);
      void queryClient.invalidateQueries({ queryKey: queryKeys.projects(workspaceId) });
    },
  });
}

export function useDeleteProject(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string): Promise<void> => {
      const { data, error } = await createClient().from("projects").delete().eq("id", id).select("id");
      throwIfError(error);
      assertAffected(data);
    },
    onSuccess: (_data, id) => {
      queryClient.removeQueries({ queryKey: queryKeys.project(id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.projects(workspaceId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.projectProgress(workspaceId) });
    },
  });
}
