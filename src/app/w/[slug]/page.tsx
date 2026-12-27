// =============================================================================
// /w/[slug] Workspace 首頁
// 顯示 workspace 基本資訊、你的角色與目前方案用量（專案數 / 成員數）
// =============================================================================
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { FolderKanban, Users } from "lucide-react";

import { RecentActivity } from "@/components/activity/recent-activity";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth";
import { PLANS } from "@/lib/plans";
import { createClient } from "@/lib/supabase/server";

export default async function WorkspaceHomePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const current = await requireUser(`/w/${slug}`);
  const t = await getTranslations();
  const supabase = await createClient();

  const { data: workspace, error } = await supabase
    .from("workspaces")
    .select("id, name, slug, plan, created_at")
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!workspace) notFound();

  // 三個查詢互不相依，平行執行
  const [membership, projects, members] = await Promise.all([
    supabase
      .from("workspace_members")
      .select("role")
      .eq("workspace_id", workspace.id)
      .eq("user_id", current.id)
      .single(),
    supabase
      .from("projects")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspace.id)
      .eq("status", "active"),
    supabase.from("workspace_members").select("user_id", { count: "exact", head: true }).eq("workspace_id", workspace.id),
  ]);

  const firstError = membership.error ?? projects.error ?? members.error;
  if (firstError) throw new Error(firstError.message);
  if (!membership.data) notFound();
  const role = membership.data.role;

  const limits = PLANS[workspace.plan].limits;
  const formatUsage = (used: number, max: number | null): string =>
    max === null ? `${used} / ${t("common.unlimited")}` : `${used} / ${max}`;

  const stats = [
    { icon: FolderKanban, label: t("workspace.projects"), value: formatUsage(projects.count ?? 0, limits.projects) },
    { icon: Users, label: t("workspace.members"), value: formatUsage(members.count ?? 0, limits.members) },
  ];

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">
          {t("workspace.welcome", { name: current.profile.full_name ?? current.email })}
        </h1>
      </div>
      <p className="mt-1.5 text-sm text-muted-foreground">{t("workspace.welcomeDesc", { workspace: workspace.name })}</p>

      <Card className="mt-8">
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>{workspace.name}</CardTitle>
            <Badge variant="secondary">{t(`roles.${role}`)}</Badge>
            <Badge>{t(`landing.plan.${workspace.plan}`)}</Badge>
          </div>
          <CardDescription className="font-mono">/w/{workspace.slug}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          {stats.map(({ icon: Icon, label, value }) => (
            <div key={label} className="flex items-center gap-3 rounded-md border px-4 py-3">
              <Icon className="h-4 w-4 text-muted-foreground" aria-hidden />
              <span className="text-sm text-muted-foreground">{label}</span>
              <span className="ml-auto font-mono text-sm">{value}</span>
            </div>
          ))}
        </CardContent>
      </Card>

      <RecentActivity />
    </div>
  );
}
