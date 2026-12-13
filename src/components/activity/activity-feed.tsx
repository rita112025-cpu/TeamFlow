// =============================================================================
// ActivityFeed：workspace 的活動紀錄頁
// 依日期分組、可依專案篩選、「載入更多」分頁、新紀錄即時出現。
// =============================================================================
"use client";

import { useMemo, useState } from "react";
import { Activity, AlertTriangle } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import { useActivityFeed, useActivityRealtime, type FeedActivity } from "@/hooks/queries/use-activity";
import { useProjects } from "@/hooks/queries/use-projects";

import { ActivityRow } from "./activity-row";

const ALL = "all";

export function ActivityFeed() {
  const t = useTranslations("feed");
  const te = useTranslations();
  const format = useFormatter();
  const { workspace } = useWorkspace();
  const [projectId, setProjectId] = useState<string>(ALL);
  const { data: projects } = useProjects(workspace.id);
  const { data, isLoading, isError, refetch, fetchNextPage, hasNextPage, isFetchingNextPage } = useActivityFeed(
    workspace.id,
    projectId === ALL ? null : projectId,
  );
  useActivityRealtime(workspace.id);

  const days = useMemo(() => groupByDay(data?.pages.flat() ?? []), [data]);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-8 sm:py-10">
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={
          <Select value={projectId} onValueChange={setProjectId}>
            <SelectTrigger className="w-48" aria-label={t("filterProject")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t("allProjects")}</SelectItem>
              {(projects ?? []).map((project) => (
                <SelectItem key={project.id} value={project.id}>
                  {project.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />

      <div className="mt-6">
        {isLoading ? (
          <FeedSkeleton />
        ) : isError ? (
          <EmptyState
            icon={AlertTriangle}
            title={te("errors.genericTitle")}
            description={te("errors.genericDesc")}
            action={<Button onClick={() => refetch()}>{te("common.retry")}</Button>}
          />
        ) : days.length === 0 ? (
          <EmptyState icon={Activity} title={t("emptyTitle")} description={t("emptyDesc")} />
        ) : (
          <div className="space-y-6">
            {days.map(({ day, items }) => (
              <section key={day} aria-label={day}>
                <h2 className="mb-1 px-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  {format.dateTime(new Date(`${day}T00:00:00`), { weekday: "short", month: "short", day: "numeric", year: "numeric" })}
                </h2>
                <div className="divide-y rounded-lg border">
                  {items.map((activity) => (
                    <ActivityRow key={activity.id} activity={activity} />
                  ))}
                </div>
              </section>
            ))}
            {hasNextPage && (
              <div className="flex justify-center">
                <Button variant="outline" loading={isFetchingNextPage} onClick={() => fetchNextPage()}>
                  {t("loadMore")}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** 依「本地日期」分組，保持新到舊 */
function groupByDay(items: FeedActivity[]): { day: string; items: FeedActivity[] }[] {
  const groups = new Map<string, FeedActivity[]>();
  for (const item of items) {
    const date = new Date(item.created_at);
    const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    groups.set(day, [...(groups.get(day) ?? []), item]);
  }
  return [...groups.entries()].map(([day, dayItems]) => ({ day, items: dayItems }));
}

export function FeedSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-live="polite">
      {[0, 1].map((group) => (
        <div key={group}>
          <Skeleton className="mb-2 ml-3 h-3 w-28" />
          <div className="divide-y rounded-lg border">
            {Array.from({ length: 4 }, (_, index) => (
              <div key={index} className="flex items-start gap-3 px-3 py-3">
                <Skeleton className="h-7 w-7 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-16" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
