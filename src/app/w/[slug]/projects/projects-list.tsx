// =============================================================================
// ProjectsList：專案列表
// -----------------------------------------------------------------------------
// - 「進行中 / 已封存」分頁
// - 卡片顯示顏色、名稱、前綴、說明、完成進度
// - Admin 以上：建立專案（免費方案達上限時停用並提示）、卡片選單（編輯 / 封存 / 刪除）
// =============================================================================
"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, Archive, FolderKanban, Plus } from "lucide-react";
import { useTranslations } from "next-intl";

import { ProjectDialog } from "@/components/projects/project-dialog";
import { ProjectMenu } from "@/components/projects/project-menu";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import { useProjectProgress, useProjects, type Project } from "@/hooks/queries/use-projects";
import { PLANS } from "@/lib/plans";

type Filter = "active" | "archived";

export function ProjectsList() {
  const t = useTranslations();
  const { workspace, can } = useWorkspace();
  const { data: projects, isLoading, isError, refetch } = useProjects(workspace.id);
  const { data: progress } = useProjectProgress(workspace.id);
  const [filter, setFilter] = useState<Filter>("active");
  const [createOpen, setCreateOpen] = useState(false);

  const canManage = can("manageProjects");
  const activeCount = projects?.filter((project) => project.status === "active").length ?? 0;
  const limit = PLANS[workspace.plan].limits.projects;
  const atLimit = limit !== null && activeCount >= limit;
  const visible = (projects ?? []).filter((project) => project.status === filter);

  const createButton = canManage && (
    <Button onClick={() => setCreateOpen(true)} disabled={atLimit}>
      <Plus />
      {t("projects.new")}
    </Button>
  );

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-8 sm:py-10">
      <PageHeader
        title={t("projects.title")}
        description={
          limit === null
            ? t("projects.countUnlimited", { count: activeCount })
            : t("projects.countWithLimit", { count: activeCount, limit })
        }
        actions={createButton}
      />

      {canManage && atLimit && (
        <Alert className="mt-6">
          <AlertTriangle />
          <p>{t("projects.limitReached", { plan: t(`landing.plan.${workspace.plan}`), limit: limit ?? 0 })}</p>
        </Alert>
      )}

      <Tabs value={filter} onValueChange={(value) => setFilter(value as Filter)} className="mt-6">
        <TabsList>
          <TabsTrigger value="active">
            <FolderKanban />
            {t("projects.active")}
          </TabsTrigger>
          <TabsTrigger value="archived">
            <Archive />
            {t("projects.archivedTab")}
          </TabsTrigger>
        </TabsList>
      </Tabs>

      <div className="mt-4">
        {isLoading ? (
          <ProjectGridSkeleton />
        ) : isError ? (
          <EmptyState
            icon={AlertTriangle}
            title={t("errors.genericTitle")}
            description={t("errors.genericDesc")}
            action={<Button onClick={() => refetch()}>{t("common.retry")}</Button>}
          />
        ) : visible.length === 0 ? (
          filter === "active" ? (
            <EmptyState
              icon={FolderKanban}
              title={t("projects.emptyTitle")}
              description={canManage ? t("projects.emptyDescAdmin") : t("projects.emptyDescMember")}
              action={createButton}
            />
          ) : (
            <EmptyState icon={Archive} title={t("projects.emptyArchived")} />
          )
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visible.map((project) => (
              <li key={project.id}>
                <ProjectCard project={project} progress={progress?.[project.id]} />
              </li>
            ))}
          </ul>
        )}
      </div>

      {canManage && <ProjectDialog open={createOpen} onOpenChange={setCreateOpen} />}
    </div>
  );
}

function ProjectCard({ project, progress }: { project: Project; progress?: { total: number; completed: number } }) {
  const t = useTranslations("projects");
  const { workspace } = useWorkspace();
  const total = progress?.total ?? 0;
  const completed = progress?.completed ?? 0;
  const percent = total ? Math.round((completed / total) * 100) : 0;

  return (
    <div className="group relative flex h-full flex-col rounded-lg border bg-card p-4 transition-colors hover:border-muted-foreground/30 hover:bg-accent/30">
      <div className="flex items-start gap-3">
        <span
          className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-xs font-semibold text-white"
          style={{ backgroundColor: project.color }}
          aria-hidden
        >
          {project.key.slice(0, 2)}
        </span>
        <div className="min-w-0 flex-1">
          <Link
            href={`/w/${workspace.slug}/projects/${project.id}`}
            className="block truncate font-medium after:absolute after:inset-0 after:content-['']"
          >
            {project.name}
          </Link>
          <p className="font-mono text-xs text-muted-foreground">{project.key}</p>
        </div>
        {/* 選單要蓋在整張卡片的連結之上 */}
        <div className="relative z-10 -mr-2 -mt-1">
          <ProjectMenu project={project} />
        </div>
      </div>

      <p className="mt-3 line-clamp-2 min-h-[2.5rem] text-sm text-muted-foreground">
        {project.description || t("noDescription")}
      </p>

      <div className="mt-4">
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>{t("progress", { completed, total })}</span>
          <span>{percent}%</span>
        </div>
        <div
          className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div className="h-full rounded-full transition-all" style={{ width: `${percent}%`, backgroundColor: project.color }} />
        </div>
      </div>
    </div>
  );
}

export function ProjectGridSkeleton() {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" role="status" aria-live="polite">
      {Array.from({ length: 6 }).map((_, index) => (
        <div key={index} className="space-y-3 rounded-lg border p-4">
          <div className="flex items-center gap-3">
            <Skeleton className="h-8 w-8 rounded-md" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3 w-12" />
            </div>
          </div>
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-1.5 w-full" />
        </div>
      ))}
    </div>
  );
}
