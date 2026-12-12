// =============================================================================
// DocsList：文件列表（樹狀縮排、搜尋標題、新增文件 / 子頁面）
// =============================================================================
"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, FileText, Plus, Search } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { toast } from "sonner";

import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import { useCreateDoc, useDocs } from "@/hooks/queries/use-docs";
import { toErrorKey } from "@/lib/app-error";
import { flattenDocTree } from "@/lib/docs";
import { positionBetween } from "@/lib/utils";

export function DocsList() {
  const t = useTranslations("docs");
  const te = useTranslations();
  const format = useFormatter();
  const router = useRouter();
  const { workspace, can } = useWorkspace();
  const { data: docs, isLoading, isError, refetch } = useDocs(workspace.id);
  const createDoc = useCreateDoc();
  const [search, setSearch] = useState("");
  const canEdit = can("editContent");

  const keyword = search.trim().toLowerCase();
  const rows = useMemo(() => {
    if (!docs) return [];
    // 搜尋時攤平顯示所有符合的文件，不看層級
    if (keyword) {
      return docs
        .filter((doc) => doc.title.toLowerCase().includes(keyword))
        .map((doc) => ({ doc, depth: 0 }));
    }
    return flattenDocTree(docs);
  }, [docs, keyword]);

  function create(parentId: string | null): void {
    const siblings = (docs ?? []).filter((doc) => doc.parent_id === parentId).sort((a, b) => a.position - b.position);
    createDoc.mutate(
      { parentId, title: t("untitled"), position: positionBetween(siblings.at(-1)?.position ?? null, null) },
      {
        onSuccess: (id) => router.push(`/w/${workspace.slug}/docs/${id}`),
        onError: (error) => toast.error(te(toErrorKey(error))),
      },
    );
  }

  const createButton = canEdit && (
    <Button onClick={() => create(null)} loading={createDoc.isPending && createDoc.variables?.parentId === null}>
      <Plus />
      {t("new")}
    </Button>
  );

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-8 sm:py-10">
      <PageHeader title={t("title")} description={t("subtitle")} actions={createButton} />

      <div className="relative mt-6">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={t("searchPlaceholder")}
          aria-label={t("searchPlaceholder")}
          className="pl-9"
        />
      </div>

      <div className="mt-4">
        {isLoading ? (
          <DocsListSkeleton />
        ) : isError ? (
          <EmptyState
            icon={AlertTriangle}
            title={te("errors.genericTitle")}
            description={te("errors.genericDesc")}
            action={<Button onClick={() => refetch()}>{t("retry")}</Button>}
          />
        ) : rows.length === 0 ? (
          keyword ? (
            <EmptyState icon={Search} title={t("noMatch")} description={t("noMatchDesc")} />
          ) : (
            <EmptyState
              icon={FileText}
              title={t("emptyTitle")}
              description={canEdit ? t("emptyDescEdit") : t("emptyDescReadOnly")}
              action={createButton}
            />
          )
        ) : (
          <ul className="divide-y rounded-lg border">
            {rows.map(({ doc, depth }) => (
              <li key={doc.id} className="group flex items-center">
                <Link
                  href={`/w/${workspace.slug}/docs/${doc.id}`}
                  style={{ paddingLeft: `${0.75 + depth * 1.25}rem` }}
                  className="flex min-w-0 flex-1 items-center gap-2 py-2.5 pr-3 text-sm transition-colors hover:bg-accent/50"
                >
                  <span aria-hidden>{doc.icon ?? "📄"}</span>
                  <span className="truncate font-medium">{doc.title}</span>
                  <span className="ml-auto hidden shrink-0 text-xs text-muted-foreground sm:block">
                    {format.relativeTime(new Date(doc.updated_at))}
                  </span>
                </Link>
                {canEdit && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="mr-1 shrink-0 opacity-0 focus-visible:opacity-100 group-hover:opacity-100"
                    onClick={() => create(doc.id)}
                    disabled={createDoc.isPending}
                    aria-label={t("addSubpageTo", { title: doc.title })}
                  >
                    <Plus />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function DocsListSkeleton() {
  return (
    <div className="divide-y rounded-lg border" role="status" aria-live="polite">
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} className="flex items-center gap-3 px-3 py-3">
          <Skeleton className="h-5 w-5" />
          <Skeleton className="h-4 w-1/3" />
        </div>
      ))}
    </div>
  );
}
