// =============================================================================
// DocView：單篇文件頁（標題、圖示、Markdown 編輯 / 預覽、子頁面、連結的任務）
// -----------------------------------------------------------------------------
// 自動儲存：停止輸入 1.2 秒後儲存；離開頁面時也會送出尚未儲存的內容。
// 衝突處理：儲存帶上 updated_at（樂觀鎖），若期間被別人改過就停止自動儲存並提示，
//           使用者可選「載入最新版本」（放棄自己的修改）或「用我的版本覆蓋」。
// 唯讀（Viewer）：只顯示渲染後的內容。
// =============================================================================
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, ChevronRight, FileText, Link2, Loader2, MoreHorizontal, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { EmptyState } from "@/components/shared/empty-state";
import { Markdown } from "@/components/shared/markdown";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import {
  fetchDoc,
  useCreateDoc,
  useDeleteDoc,
  useDoc,
  useDocLinkedTasks,
  useDocs,
  useSaveDoc,
  useSyncDocLinks,
  type Doc,
} from "@/hooks/queries/use-docs";
import { useProjects } from "@/hooks/queries/use-projects";
import { AppError, toErrorKey } from "@/lib/app-error";
import { extractLinkedTaskIds, getAncestors } from "@/lib/docs";
import { taskKey } from "@/lib/tasks";
import { cn, positionBetween } from "@/lib/utils";

import { DocEditor } from "./doc-editor";

const AUTOSAVE_DELAY_MS = 1200;
const EMOJIS = ["📄", "📝", "📌", "📅", "📊", "💡", "🎯", "🚀", "🧭", "📚", "🔧", "🐛", "✅", "🔒", "💬", "🎨"];

type SaveStatus = "saved" | "dirty" | "saving" | "error" | "conflict";

export function DocView({ docId }: { docId: string }) {
  const t = useTranslations("docs");
  const te = useTranslations("errors");
  const { workspace } = useWorkspace();
  const { data: doc, isLoading, isError, refetch } = useDoc(docId);

  if (isLoading) return <DocSkeleton />;

  if (isError) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-10">
        <EmptyState
          icon={AlertTriangle}
          title={te("genericTitle")}
          action={<Button onClick={() => refetch()}>{t("retry")}</Button>}
        />
      </div>
    );
  }

  if (!doc || doc.workspace_id !== workspace.id) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-10">
        <EmptyState
          icon={FileText}
          title={t("notFoundTitle")}
          description={t("notFoundDesc")}
          action={
            <Button asChild>
              <Link href={`/w/${workspace.slug}/docs`}>{t("backToDocs")}</Link>
            </Button>
          }
        />
      </div>
    );
  }

  return <DocPage key={doc.id} doc={doc} />;
}

export function DocSkeleton() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-8" role="status" aria-live="polite">
      <Skeleton className="h-4 w-48" />
      <Skeleton className="mt-6 h-10 w-2/3" />
      <div className="mt-8 space-y-3">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-11/12" />
        <Skeleton className="h-4 w-4/5" />
        <Skeleton className="h-4 w-full" />
      </div>
    </div>
  );
}

function DocPage({ doc }: { doc: Doc }) {
  const t = useTranslations("docs");
  const tc = useTranslations("common");
  const router = useRouter();
  const { workspace, user, can } = useWorkspace();
  const canEdit = can("editContent");
  const canDelete = canEdit && (can("manageProjects") || doc.created_by === user.id);

  const [title, setTitle] = useState(doc.title);
  const [icon, setIcon] = useState<string | null>(doc.icon);
  const [content, setContent] = useState(doc.content);
  const [status, setStatus] = useState<SaveStatus>("saved");
  const [mode, setMode] = useState<"edit" | "preview">(canEdit ? "edit" : "preview");
  const [deleteOpen, setDeleteOpen] = useState(false);

  const saveDoc = useSaveDoc();
  const syncLinks = useSyncDocLinks(doc.id);
  const deleteDoc = useDeleteDoc();
  const createDoc = useCreateDoc();
  const { data: allDocs } = useDocs(workspace.id);
  const { data: linkedTasks } = useDocLinkedTasks(doc.id);
  const { data: projects } = useProjects(workspace.id);

  // 最新的編輯內容與儲存狀態放在 ref，讓計時器、離開頁面時讀到的是最新值
  const latest = useRef({ title, icon, content });
  latest.current = { title, icon, content };
  const saved = useRef({ title: doc.title, icon: doc.icon, content: doc.content });
  const baseUpdatedAt = useRef(doc.updated_at);
  const statusRef = useRef<SaveStatus>("saved");
  statusRef.current = status;
  const inFlight = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const isDirty = (): boolean =>
    latest.current.title !== saved.current.title ||
    latest.current.icon !== saved.current.icon ||
    latest.current.content !== saved.current.content;

  const flush = useCallback(async (): Promise<void> => {
    if (inFlight.current || statusRef.current === "conflict" || !isDirty()) return;
    const snapshot = latest.current;
    inFlight.current = true;
    setStatus("saving");
    try {
      const result = await saveDoc.mutateAsync({
        id: doc.id,
        expectedUpdatedAt: baseUpdatedAt.current,
        patch: { title: snapshot.title.trim() || t("untitled"), icon: snapshot.icon, content: snapshot.content },
      });
      baseUpdatedAt.current = result.updated_at;
      saved.current = snapshot;
      inFlight.current = false;
      void syncLinks.mutateAsync(extractLinkedTaskIds(snapshot.content)).catch((error: unknown) => {
        console.warn("同步文件連結的任務失敗", error);
      });
      if (isDirty()) {
        // 儲存期間又有新的修改，接著再存一次
        timer.current = setTimeout(() => void flush(), AUTOSAVE_DELAY_MS);
        setStatus("dirty");
      } else {
        setStatus("saved");
      }
    } catch (error) {
      inFlight.current = false;
      if (error instanceof AppError && error.key === "errors.docConflict") {
        setStatus("conflict");
      } else {
        setStatus("error");
        toast.error(t(toErrorKey(error)));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只依賴 ref 與穩定的 mutation 函式
  }, [doc.id, saveDoc.mutateAsync, syncLinks.mutateAsync, t]);

  // 內容有變動 → 排程自動儲存
  useEffect(() => {
    if (!canEdit || !isDirty() || statusRef.current === "conflict") return;
    setStatus((current) => (current === "saving" ? current : "dirty"));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), AUTOSAVE_DELAY_MS);
    return () => clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- isDirty 只讀 ref
  }, [title, icon, content, canEdit, flush]);

  // 離開頁面（切換路由）時把尚未儲存的內容送出
  useEffect(() => {
    return () => {
      clearTimeout(timer.current);
      void flush();
    };
  }, [flush]);

  // 關閉分頁 / 重新整理前提醒尚有未儲存的內容
  useEffect(() => {
    const handler = (event: BeforeUnloadEvent): void => {
      if (statusRef.current === "dirty" || statusRef.current === "saving" || statusRef.current === "error") {
        event.preventDefault();
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, []);

  /** 衝突：載入伺服器上的最新版本，放棄本地修改 */
  async function reloadLatest(): Promise<void> {
    try {
      const latestDoc = await fetchDoc(doc.id);
      if (!latestDoc) return;
      baseUpdatedAt.current = latestDoc.updated_at;
      saved.current = { title: latestDoc.title, icon: latestDoc.icon, content: latestDoc.content };
      setTitle(latestDoc.title);
      setIcon(latestDoc.icon);
      setContent(latestDoc.content);
      setStatus("saved");
    } catch (error) {
      toast.error(t(toErrorKey(error)));
    }
  }

  /** 衝突：用我的版本覆蓋（以最新的 updated_at 重新儲存） */
  async function overwrite(): Promise<void> {
    try {
      const latestDoc = await fetchDoc(doc.id);
      if (latestDoc) baseUpdatedAt.current = latestDoc.updated_at;
      statusRef.current = "dirty";
      setStatus("dirty");
      await flush();
    } catch (error) {
      toast.error(t(toErrorKey(error)));
    }
  }

  function handleDelete(): void {
    deleteDoc.mutate(doc.id, {
      onSuccess: () => {
        toast.success(t("deleted"));
        // 已刪除，離開時不需要再儲存
        saved.current = latest.current;
        router.push(doc.parent_id ? `/w/${workspace.slug}/docs/${doc.parent_id}` : `/w/${workspace.slug}/docs`);
      },
      onError: (error) => toast.error(t(toErrorKey(error))),
    });
  }

  function addSubpage(): void {
    const siblings = (allDocs ?? []).filter((item) => item.parent_id === doc.id);
    createDoc.mutate(
      { parentId: doc.id, title: t("untitled"), position: positionBetween(siblings.at(-1)?.position ?? null, null) },
      {
        onSuccess: (id) => router.push(`/w/${workspace.slug}/docs/${id}`),
        onError: (error) => toast.error(t(toErrorKey(error))),
      },
    );
  }

  const ancestors = getAncestors(allDocs ?? [], doc.id);
  const subpages = (allDocs ?? []).filter((item) => item.parent_id === doc.id).sort((a, b) => a.position - b.position);
  const keyByProject = new Map((projects ?? []).map((project) => [project.id, project.key]));

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-8 sm:py-10">
      {/* ---------- 麵包屑 + 狀態 + 選單 ---------- */}
      <div className="flex items-center gap-2">
        <nav aria-label={t("breadcrumb")} className="flex min-w-0 flex-1 items-center gap-1 text-sm text-muted-foreground">
          <Link href={`/w/${workspace.slug}/docs`} className="shrink-0 hover:text-foreground hover:underline">
            {t("title")}
          </Link>
          {ancestors.map((ancestor) => (
            <span key={ancestor.id} className="flex min-w-0 items-center gap-1">
              <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <Link href={`/w/${workspace.slug}/docs/${ancestor.id}`} className="truncate hover:text-foreground hover:underline">
                {ancestor.icon} {ancestor.title}
              </Link>
            </span>
          ))}
        </nav>
        {canEdit && <SaveIndicator status={status} />}
        {canDelete && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label={t("moreActions")}>
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem destructive onSelect={() => setDeleteOpen(true)}>
                <Trash2 />
                {t("delete")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      {status === "conflict" && (
        <Alert variant="destructive" className="mt-4">
          <AlertTriangle />
          <div className="space-y-2">
            <p className="font-medium">{t("conflictTitle")}</p>
            <p className="text-sm">{t("conflictDesc")}</p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => void reloadLatest()}>
                {t("reloadLatest")}
              </Button>
              <Button size="sm" onClick={() => void overwrite()}>
                {t("overwrite")}
              </Button>
            </div>
          </div>
        </Alert>
      )}

      {/* ---------- 圖示 + 標題 ---------- */}
      <div className="mt-6 flex items-start gap-2">
        {canEdit ? (
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="ghost" className="h-12 w-12 shrink-0 text-3xl" aria-label={t("changeIcon")}>
                {icon ?? <FileText className="h-6 w-6 text-muted-foreground" />}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-64">
              <div className="grid grid-cols-8 gap-1">
                {EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => setIcon(emoji)}
                    className="flex h-7 w-7 items-center justify-center rounded text-lg hover:bg-accent"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
              {icon && (
                <Button variant="ghost" size="sm" className="mt-2 w-full" onClick={() => setIcon(null)}>
                  {t("removeIcon")}
                </Button>
              )}
            </PopoverContent>
          </Popover>
        ) : (
          icon && <span className="flex h-12 w-12 shrink-0 items-center justify-center text-3xl">{icon}</span>
        )}
        {canEdit ? (
          <Input
            value={title}
            maxLength={200}
            onChange={(event) => setTitle(event.target.value)}
            placeholder={t("untitled")}
            aria-label={t("titleLabel")}
            className="h-12 border-transparent px-2 text-3xl font-bold shadow-none hover:border-input focus-visible:border-input"
          />
        ) : (
          <h1 className="px-2 text-3xl font-bold leading-[3rem]">{title}</h1>
        )}
      </div>

      {/* ---------- 內容 ---------- */}
      <div className="mt-4">
        {canEdit && (
          <Tabs value={mode} onValueChange={(value) => setMode(value as "edit" | "preview")} className="mb-2">
            <TabsList className="h-8">
              <TabsTrigger value="edit" className="text-xs">
                {t("edit")}
              </TabsTrigger>
              <TabsTrigger value="preview" className="text-xs">
                {t("preview")}
              </TabsTrigger>
            </TabsList>
          </Tabs>
        )}
        {canEdit && mode === "edit" ? (
          <>
            <DocEditor value={content} onChange={setContent} />
            <p className="mt-1 text-xs text-muted-foreground">{t("slashHint")}</p>
          </>
        ) : content ? (
          <Markdown content={content} />
        ) : (
          <p className="text-sm text-muted-foreground">{t("emptyContent")}</p>
        )}
      </div>

      {/* ---------- 連結的任務 ---------- */}
      <section className="mt-10 border-t pt-6" aria-labelledby="doc-linked-tasks">
        <h2 id="doc-linked-tasks" className="mb-2 flex items-center gap-1.5 text-sm font-medium">
          <Link2 className="h-3.5 w-3.5" />
          {t("linkedTasks")}
        </h2>
        {!linkedTasks?.length ? (
          <p className="text-sm text-muted-foreground">{t("noLinkedTasks")}</p>
        ) : (
          <ul className="grid gap-1">
            {linkedTasks.flatMap((link) =>
              link.task
                ? [
                    <li key={link.task_id}>
                      <Link
                        href={`/w/${workspace.slug}/projects/${link.task.project_id}?task=${link.task.id}`}
                        className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent"
                      >
                        <span className="font-mono text-[11px] text-muted-foreground">
                          {taskKey(keyByProject.get(link.task.project_id) ?? "", link.task.number)}
                        </span>
                        <span className={cn("truncate", link.task.completed_at && "text-muted-foreground line-through")}>
                          {link.task.title}
                        </span>
                      </Link>
                    </li>,
                  ]
                : [],
            )}
          </ul>
        )}
      </section>

      {/* ---------- 子頁面 ---------- */}
      <section className="mt-8" aria-labelledby="doc-subpages">
        <div className="mb-2 flex items-center justify-between">
          <h2 id="doc-subpages" className="text-sm font-medium">
            {t("subpages")}
          </h2>
          {canEdit && (
            <Button variant="ghost" size="sm" onClick={addSubpage} loading={createDoc.isPending}>
              {!createDoc.isPending && <Plus />}
              {t("addSubpage")}
            </Button>
          )}
        </div>
        {subpages.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("noSubpages")}</p>
        ) : (
          <ul className="grid gap-1">
            {subpages.map((subpage) => (
              <li key={subpage.id}>
                <Link
                  href={`/w/${workspace.slug}/docs/${subpage.id}`}
                  className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent"
                >
                  <span>{subpage.icon ?? "📄"}</span>
                  <span className="truncate">{subpage.title}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteConfirmTitle", { title: title || t("untitled") })}</AlertDialogTitle>
            <AlertDialogDescription>
              {subpages.length > 0 ? t("deleteConfirmWithSubpages", { count: subpages.length }) : t("deleteConfirmDesc")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteDoc.isPending}>{tc("cancel")}</AlertDialogCancel>
            <Button variant="destructive" loading={deleteDoc.isPending} onClick={handleDelete}>
              {t("delete")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function SaveIndicator({ status }: { status: SaveStatus }) {
  const t = useTranslations("docs");
  if (status === "saving") {
    return (
      <span className="flex items-center gap-1 text-xs text-muted-foreground" role="status">
        <Loader2 className="h-3 w-3 animate-spin" />
        {t("saving")}
      </span>
    );
  }
  if (status === "dirty") return <span className="text-xs text-muted-foreground">{t("unsaved")}</span>;
  if (status === "error") return <span className="text-xs text-destructive">{t("saveFailed")}</span>;
  if (status === "conflict") return <span className="text-xs text-destructive">{t("conflictBadge")}</span>;
  return (
    <span className="flex items-center gap-1 text-xs text-muted-foreground" role="status">
      <CheckCircle2 className="h-3 w-3" />
      {t("saved")}
    </span>
  );
}
