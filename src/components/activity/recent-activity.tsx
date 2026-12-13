// =============================================================================
// RecentActivity：workspace 首頁的「最近活動」卡片（最新 6 筆，連到完整 Feed）
// =============================================================================
"use client";

import Link from "next/link";
import { Activity } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import { useActivityFeed, useActivityRealtime } from "@/hooks/queries/use-activity";

import { FeedSkeleton } from "./activity-feed";
import { ActivityRow } from "./activity-row";

export function RecentActivity() {
  const t = useTranslations("feed");
  const te = useTranslations("errors");
  const { workspace } = useWorkspace();
  const { data, isLoading, isError, refetch } = useActivityFeed(workspace.id, null, 6);
  useActivityRealtime(workspace.id);

  const items = data?.pages[0] ?? [];

  return (
    <Card className="mt-6">
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle className="text-base">{t("recent")}</CardTitle>
        <Button asChild variant="ghost" size="sm">
          <Link href={`/w/${workspace.slug}/activity`}>{t("viewAll")}</Link>
        </Button>
      </CardHeader>
      <CardContent className="p-0">
        {isLoading ? (
          <div className="px-3 pb-3">
            <FeedSkeleton />
          </div>
        ) : isError ? (
          <div className="flex flex-col items-center gap-2 px-4 py-8 text-sm text-muted-foreground">
            <p>{te("genericTitle")}</p>
            <Button size="sm" variant="outline" onClick={() => refetch()}>
              {t("retry")}
            </Button>
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-4 py-10 text-center text-sm text-muted-foreground">
            <Activity className="h-6 w-6" />
            <p>{t("emptyTitle")}</p>
          </div>
        ) : (
          <div className="divide-y border-t">
            {items.map((activity) => (
              <ActivityRow key={activity.id} activity={activity} />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
