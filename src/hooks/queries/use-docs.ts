// =============================================================================
// 文件的資料存取（docs、doc_task_links）
// -----------------------------------------------------------------------------
// - 列表只查摘要欄位（不含 content），內容在開啟文件時才查
// - 儲存使用「樂觀鎖」：UPDATE 帶上讀取時的 updated_at，若期間被別人改過就影響 0 列，
//   回報 errors.docConflict，由畫面讓使用者選擇重新載入或覆蓋
// - 文件 ↔ 任務連結由內容中的任務連結解析而來，儲存後同步到 doc_task_links
// =============================================================================
"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useWorkspace } from "@/components/workspace/workspace-provider";
import { AppError, assertAffected, throwIfError } from "@/lib/app-error";
import { queryKeys } from "@/lib/query-keys";
import { createClient } from "@/lib/supabase/client";
import type { Tables } from "@/types/database";

export type Doc = Omit<Tables<"docs">, "search_vector">;
export type DocSummary = Pick<
  Tables<"docs">,
  "id" | "parent_id" | "title" | "icon" | "position" | "project_id" | "is_archived" | "updated_at" | "created_by"
>;

const SUMMARY_COLUMNS = "id, parent_id, title, icon, position, project_id, is_archived, updated_at, created_by";
const DOC_COLUMNS =
  "id, workspace_id, project_id, parent_id, title, icon, content, position, is_archived, created_by, updated_by, created_at, updated_at";

export function useDocs(workspaceId: string) {
  return useQuery({
    queryKey: queryKeys.docs(workspaceId),
    queryFn: async (): Promise<DocSummary[]> => {
      const { data, error } = await createClient()
        .from("docs")
        .select(SUMMARY_COLUMNS)
        .eq("workspace_id", workspaceId)
        .eq("is_archived", false)
        .order("position", { ascending: true });
      throwIfError(error);
      return (data ?? []) as DocSummary[];
    },
  });
}

/** 直接查單篇文件（沒有就回 null） */
export async function fetchDoc(docId: string): Promise<Doc | null> {
  const { data, error } = await createClient().from("docs").select(DOC_COLUMNS).eq("id", docId).maybeSingle();
  throwIfError(error);
  return (data as Doc | null) ?? null;
}

export function useDoc(docId: string) {
  return useQuery({
    queryKey: queryKeys.doc(docId),
    queryFn: () => fetchDoc(docId),
    // 編輯中的內容以畫面狀態為準，不要因為視窗聚焦就重抓
    refetchOnWindowFocus: false,
  });
}

export function useCreateDoc() {
  const queryClient = useQueryClient();
  const { workspace } = useWorkspace();
  return useMutation({
    mutationFn: async (input: { parentId: string | null; title: string; position: number }): Promise<string> => {
      const { data, error } = await createClient()
        .from("docs")
        .insert({ workspace_id: workspace.id, parent_id: input.parentId, title: input.title, position: input.position })
        .select("id")
        .single();
      throwIfError(error);
      return (data as { id: string }).id;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.docs(workspace.id) }),
  });
}

export interface SaveDocInput {
  id: string;
  /** 讀取 / 上次儲存時的 updated_at（樂觀鎖） */
  expectedUpdatedAt: string;
  patch: { title?: string; icon?: string | null; content?: string };
}

export function useSaveDoc() {
  const queryClient = useQueryClient();
  const { workspace } = useWorkspace();
  return useMutation({
    mutationFn: async ({ id, expectedUpdatedAt, patch }: SaveDocInput): Promise<Doc> => {
      const { data, error } = await createClient()
        .from("docs")
        .update(patch)
        .eq("id", id)
        .eq("updated_at", expectedUpdatedAt)
        .select(DOC_COLUMNS);
      throwIfError(error);
      // 0 列 = 被別人改過（或沒有權限），再查一次區分
      if (!data || data.length === 0) {
        const current = await fetchDoc(id);
        throw new AppError(current ? "errors.docConflict" : "errors.permissionDenied");
      }
      return data[0] as Doc;
    },
    onSuccess: (doc) => {
      queryClient.setQueryData(queryKeys.doc(doc.id), doc);
      void queryClient.invalidateQueries({ queryKey: queryKeys.docs(workspace.id) });
    },
  });
}

export function useDeleteDoc() {
  const queryClient = useQueryClient();
  const { workspace } = useWorkspace();
  return useMutation({
    mutationFn: async (id: string): Promise<void> => {
      const { data, error } = await createClient().from("docs").delete().eq("id", id).select("id");
      throwIfError(error);
      assertAffected(data);
    },
    onSuccess: (_data, id) => {
      queryClient.removeQueries({ queryKey: queryKeys.doc(id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.docs(workspace.id) });
    },
  });
}

// -----------------------------------------------------------------------------
// 文件 ↔ 任務連結
// -----------------------------------------------------------------------------
export interface LinkedTask {
  task_id: string;
  task: { id: string; title: string; number: number; project_id: string; completed_at: string | null } | null;
}

/** 文件連結的任務 */
export function useDocLinkedTasks(docId: string) {
  return useQuery({
    queryKey: queryKeys.docTasks(docId),
    queryFn: async (): Promise<LinkedTask[]> => {
      const { data, error } = await createClient()
        .from("doc_task_links")
        .select("task_id, task:tasks(id, title, number, project_id, completed_at)")
        .eq("doc_id", docId);
      throwIfError(error);
      return (data ?? []) as unknown as LinkedTask[];
    },
  });
}

/** 連結到某個任務的文件（任務詳情顯示） */
export function useTaskDocs(taskId: string) {
  return useQuery({
    queryKey: queryKeys.taskDocs(taskId),
    queryFn: async (): Promise<{ id: string; title: string; icon: string | null }[]> => {
      const { data, error } = await createClient()
        .from("doc_task_links")
        .select("doc:docs(id, title, icon)")
        .eq("task_id", taskId);
      throwIfError(error);
      const rows = (data ?? []) as unknown as { doc: { id: string; title: string; icon: string | null } | null }[];
      return rows.flatMap((row) => (row.doc ? [row.doc] : []));
    },
  });
}

/**
 * 讓 doc_task_links 與文件內容一致：新增內容中有、資料表沒有的；刪除相反的。
 * 連到已刪除 / 無權限的任務時 trigger 會拒絕該筆，單筆失敗不影響其他筆。
 */
export function useSyncDocLinks(docId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (wantedTaskIds: string[]): Promise<void> => {
      const supabase = createClient();
      const { data, error } = await supabase.from("doc_task_links").select("task_id").eq("doc_id", docId);
      throwIfError(error);
      const existing = new Set((data ?? []).map((row) => row.task_id));
      const wanted = new Set(wantedTaskIds);

      const toAdd = [...wanted].filter((id) => !existing.has(id));
      const toRemove = [...existing].filter((id) => !wanted.has(id));

      await Promise.allSettled(
        toAdd.map(async (taskId) => {
          const { error: insertError } = await supabase.from("doc_task_links").insert({ doc_id: docId, task_id: taskId });
          throwIfError(insertError);
        }),
      );
      if (toRemove.length > 0) {
        const { error: deleteError } = await supabase
          .from("doc_task_links")
          .delete()
          .eq("doc_id", docId)
          .in("task_id", toRemove);
        throwIfError(deleteError);
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.docTasks(docId) });
      void queryClient.invalidateQueries({ queryKey: ["task"], predicate: (query) => query.queryKey[2] === "docs" });
    },
  });
}

// -----------------------------------------------------------------------------
// 搜尋任務（/ 指令「連結任務」使用）
// -----------------------------------------------------------------------------
export interface TaskSearchResult {
  id: string;
  title: string;
  project_id: string;
  number: number;
}

export function useTaskSearch(workspaceId: string, query: string) {
  const trimmed = query.trim();
  return useQuery({
    queryKey: ["workspace", workspaceId, "task-search", trimmed] as const,
    enabled: trimmed.length > 0,
    staleTime: 15_000,
    queryFn: async (): Promise<TaskSearchResult[]> => {
      const { data, error } = await createClient().rpc("search_workspace", {
        p_workspace_id: workspaceId,
        p_query: trimmed,
        p_limit: 20,
      });
      throwIfError(error);
      return (data ?? []).flatMap((row) =>
        row.kind === "task" && row.project_id && row.number !== null
          ? [{ id: row.id, title: row.title, project_id: row.project_id, number: row.number }]
          : [],
      );
    },
  });
}
