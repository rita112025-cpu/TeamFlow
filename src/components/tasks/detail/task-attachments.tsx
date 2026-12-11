// =============================================================================
// TaskAttachments：附件
// - 點擊或拖放檔案上傳（單檔 50MB；儲存總量依方案，由 DB / Storage 政策強制）
// - 下載時產生 60 秒有效的簽名連結
// - 上傳者本人或 Admin 以上可刪除
// =============================================================================
"use client";

import { useRef, useState } from "react";
import { Download, FileText, Image as ImageIcon, Paperclip, Trash2, Upload } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import {
  getAttachmentUrl,
  useAttachments,
  useDeleteAttachment,
  useUploadAttachment,
  type Attachment,
} from "@/hooks/queries/use-task-details";
import { toErrorKey } from "@/lib/app-error";
import { cn, formatBytes } from "@/lib/utils";

export function TaskAttachments({ taskId, canEdit }: { taskId: string; canEdit: boolean }) {
  const t = useTranslations();
  const format = useFormatter();
  const { user, can } = useWorkspace();
  const { data: attachments, isLoading } = useAttachments(taskId);
  const upload = useUploadAttachment(taskId);
  const remove = useDeleteAttachment(taskId);
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  /** 依序上傳（避免同時上傳造成額度檢查的誤差） */
  async function uploadFiles(files: FileList | File[]): Promise<void> {
    for (const file of Array.from(files)) {
      try {
        await upload.mutateAsync(file);
        toast.success(t("attachments.uploaded", { name: file.name }));
      } catch (error) {
        toast.error(`${file.name}：${t(toErrorKey(error))}`);
      }
    }
  }

  async function download(attachment: Attachment): Promise<void> {
    try {
      const url = await getAttachmentUrl(attachment);
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (error) {
      toast.error(t(toErrorKey(error)));
    }
  }

  function handleDelete(attachment: Attachment): void {
    remove.mutate(attachment, {
      onSuccess: () => toast.success(t("attachments.deleted")),
      onError: (error) => toast.error(t(toErrorKey(error))),
    });
  }

  return (
    <section
      aria-labelledby="attachments-heading"
      onDragOver={(event) => {
        if (!canEdit) return;
        event.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(event) => {
        if (!canEdit) return;
        event.preventDefault();
        setDragOver(false);
        void uploadFiles(event.dataTransfer.files);
      }}
      className={cn("rounded-md transition-colors", dragOver && "bg-primary/5 ring-2 ring-primary/40")}
    >
      <div className="mb-2 flex items-center gap-2">
        <h3 id="attachments-heading" className="flex items-center gap-1.5 text-sm font-medium">
          <Paperclip className="h-3.5 w-3.5" />
          {t("attachments.title")}
        </h3>
        {attachments && attachments.length > 0 && <span className="text-xs text-muted-foreground">{attachments.length}</span>}
        {canEdit && (
          <>
            <input
              ref={inputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(event) => {
                if (event.target.files) void uploadFiles(event.target.files);
                event.target.value = "";
              }}
            />
            <Button
              variant="ghost"
              size="sm"
              className="ml-auto"
              loading={upload.isPending}
              onClick={() => inputRef.current?.click()}
            >
              {!upload.isPending && <Upload />}
              {t("attachments.upload")}
            </Button>
          </>
        )}
      </div>

      {isLoading ? (
        <Skeleton className="h-12 w-full" />
      ) : !attachments?.length ? (
        <p className="rounded-md border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">
          {canEdit ? t("attachments.emptyDrop") : t("attachments.empty")}
        </p>
      ) : (
        <ul className="grid gap-1.5">
          {attachments.map((attachment) => {
            const Icon = attachment.mime_type.startsWith("image/") ? ImageIcon : FileText;
            const canDelete = canEdit && (attachment.uploaded_by === user.id || can("manageProjects"));
            return (
              <li key={attachment.id} className="flex items-center gap-2.5 rounded-md border px-2.5 py-2">
                <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">{attachment.file_name}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {formatBytes(attachment.size_bytes)} · {format.relativeTime(new Date(attachment.created_at))}
                  </p>
                </div>
                <Button variant="ghost" size="icon" onClick={() => download(attachment)} aria-label={t("attachments.download")}>
                  <Download />
                </Button>
                {canDelete && (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => handleDelete(attachment)}
                    disabled={remove.isPending && remove.variables?.id === attachment.id}
                    aria-label={t("attachments.delete")}
                  >
                    <Trash2 />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
