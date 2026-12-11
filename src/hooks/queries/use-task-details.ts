// =============================================================================
// 任務詳情面板用的資料：留言、附件、活動紀錄
// -----------------------------------------------------------------------------
// 只有打開任務詳情時才查詢（各自獨立快取，key 以 taskId 區分）
// 附件放在私有 bucket，下載時產生 60 秒有效的 signed URL
// =============================================================================
"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useWorkspace } from "@/components/workspace/workspace-provider";
import { AppError, assertAffected, throwIfError } from "@/lib/app-error";
import { queryKeys } from "@/lib/query-keys";
import { createClient } from "@/lib/supabase/client";
import type { Json, Tables } from "@/types/database";

type ProfileLite = Pick<Tables<"profiles">, "id" | "full_name" | "email" | "avatar_url">;

export type Comment = Tables<"comments"> & { author: ProfileLite | null };
export type Attachment = Tables<"attachments">;
export type Activity = Pick<Tables<"activities">, "id" | "action" | "metadata" | "created_at" | "actor_id"> & {
  actor: ProfileLite | null;
};

export const ATTACHMENT_MAX_BYTES = 50 * 1024 * 1024;
const PROFILE_COLUMNS = "id, full_name, email, avatar_url";

// -----------------------------------------------------------------------------
// 留言
// -----------------------------------------------------------------------------
export function useComments(taskId: string) {
  return useQuery({
    queryKey: queryKeys.comments(taskId),
    queryFn: async (): Promise<Comment[]> => {
      const { data, error } = await createClient()
        .from("comments")
        .select(`*, author:profiles!comments_author_id_fkey(${PROFILE_COLUMNS})`)
        .eq("task_id", taskId)
        .order("created_at", { ascending: true });
      throwIfError(error);
      return (data ?? []) as Comment[];
    },
  });
}

export function useCreateComment(taskId: string) {
  const queryClient = useQueryClient();
  const { user } = useWorkspace();
  return useMutation({
    mutationFn: async ({ body, mentionedUserIds }: { body: string; mentionedUserIds: string[] }) => {
      const { error } = await createClient()
        .from("comments")
        .insert({ task_id: taskId, body, author_id: user.id, mentioned_user_ids: mentionedUserIds });
      throwIfError(error);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.comments(taskId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.taskActivity(taskId) });
    },
  });
}

export function useUpdateComment(taskId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, body, mentionedUserIds }: { id: string; body: string; mentionedUserIds: string[] }) => {
      // DB trigger 只會通知「新增」的 @ 對象，舊的不會重複通知
      const { data, error } = await createClient()
        .from("comments")
        .update({ body, mentioned_user_ids: mentionedUserIds })
        .eq("id", id)
        .select("id");
      throwIfError(error);
      assertAffected(data);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.comments(taskId) }),
  });
}

export function useDeleteComment(taskId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await createClient().from("comments").delete().eq("id", id).select("id");
      throwIfError(error);
      assertAffected(data);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.comments(taskId) }),
  });
}

// -----------------------------------------------------------------------------
// 附件
// -----------------------------------------------------------------------------
export function useAttachments(taskId: string) {
  return useQuery({
    queryKey: queryKeys.attachments(taskId),
    queryFn: async (): Promise<Attachment[]> => {
      const { data, error } = await createClient()
        .from("attachments")
        .select("*")
        .eq("task_id", taskId)
        .order("created_at", { ascending: false });
      throwIfError(error);
      return data ?? [];
    },
  });
}

/** 檔名只留安全字元，避免 Storage 路徑問題（原始檔名另存在 file_name） */
function safeFileName(name: string): string {
  return name.normalize("NFKD").replace(/[^\w.-]+/g, "_").slice(-80) || "file";
}

export function useUploadAttachment(taskId: string) {
  const queryClient = useQueryClient();
  const { workspace, user } = useWorkspace();
  return useMutation({
    mutationFn: async (file: File): Promise<void> => {
      if (file.size > ATTACHMENT_MAX_BYTES) throw new AppError("errors.attachmentTooLarge");
      const supabase = createClient();
      const path = `${workspace.id}/${taskId}/${crypto.randomUUID()}-${safeFileName(file.name)}`;

      const { error: uploadError } = await supabase.storage
        .from("attachments")
        .upload(path, file, { contentType: file.type || "application/octet-stream", upsert: false });
      if (uploadError) {
        console.error("附件上傳失敗", uploadError.message);
        throw new AppError("errors.uploadFailed");
      }

      const { error } = await supabase.from("attachments").insert({
        task_id: taskId,
        storage_path: path,
        file_name: file.name,
        mime_type: file.type || "application/octet-stream",
        size_bytes: file.size,
        uploaded_by: user.id,
      });
      if (error) {
        // metadata 寫入失敗（例如超過方案儲存空間）→ 刪掉已上傳的實體檔
        await supabase.storage.from("attachments").remove([path]);
        throwIfError(error);
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.attachments(taskId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.taskActivity(taskId) });
    },
  });
}

export function useDeleteAttachment(taskId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (attachment: Attachment): Promise<void> => {
      const supabase = createClient();
      const { data, error } = await supabase.from("attachments").delete().eq("id", attachment.id).select("id");
      throwIfError(error);
      assertAffected(data);
      const { error: storageError } = await supabase.storage.from("attachments").remove([attachment.storage_path]);
      // metadata 已刪除，實體檔刪除失敗只記錄（不影響使用者）
      if (storageError) console.error("刪除附件檔案失敗", storageError.message);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.attachments(taskId) }),
  });
}

/** 產生 60 秒有效的下載連結 */
export async function getAttachmentUrl(attachment: Attachment): Promise<string> {
  const { data, error } = await createClient()
    .storage.from("attachments")
    .createSignedUrl(attachment.storage_path, 60, { download: attachment.file_name });
  if (error || !data) {
    console.error("產生下載連結失敗", error?.message);
    throw new AppError("errors.downloadFailed");
  }
  return data.signedUrl;
}

// -----------------------------------------------------------------------------
// 活動紀錄
// -----------------------------------------------------------------------------
export function useTaskActivity(taskId: string) {
  return useQuery({
    queryKey: queryKeys.taskActivity(taskId),
    queryFn: async (): Promise<Activity[]> => {
      const { data, error } = await createClient()
        .from("activities")
        .select(`id, action, metadata, created_at, actor_id, actor:profiles!activities_actor_id_fkey(${PROFILE_COLUMNS})`)
        .eq("task_id", taskId)
        .order("created_at", { ascending: false })
        .limit(50);
      throwIfError(error);
      return (data ?? []) as Activity[];
    },
  });
}

/** 從 activity.metadata 取字串欄位 */
export function metaString(metadata: Json, key: string): string | null {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return null;
  const value = metadata[key];
  return typeof value === "string" ? value : null;
}
