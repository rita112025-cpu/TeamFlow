// =============================================================================
// /onboarding 登入後的入口
// -----------------------------------------------------------------------------
// - 已加入任何 workspace → 直接導向上次使用的（或第一個）workspace
// - 還沒有 workspace，或網址帶 ?new=1（之後「建立新 workspace」按鈕用）→ 顯示建立表單
// =============================================================================
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { AppTopBar } from "@/components/shared/app-top-bar";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { slugify } from "@/lib/utils";

import { CreateWorkspaceForm } from "./create-workspace-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("onboarding");
  return { title: t("title") };
}

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const current = await requireUser("/onboarding");
  const t = await getTranslations("onboarding");

  if ((await searchParams).new !== "1") {
    const supabase = await createClient();
    const { data: memberships, error } = await supabase
      .from("workspace_members")
      .select("workspace:workspaces(id, slug)")
      .eq("user_id", current.id);

    if (error) throw new Error(error.message);

    const workspaces = (memberships ?? []).flatMap((row) => (row.workspace ? [row.workspace] : []));
    const target = workspaces.find((ws) => ws.id === current.profile.last_workspace_id) ?? workspaces[0];
    if (target) redirect(`/w/${target.slug}`);
  }

  // 預設 workspace 名稱：「{名字} 的團隊」；名字無法轉成英數 slug 時用隨機後綴
  const displayName = current.profile.full_name ?? current.email.split("@")[0] ?? "";
  const defaultName = t("defaultWorkspaceName", { name: displayName });
  const fallbackSlug = `team-${crypto.randomUUID().slice(0, 6)}`;
  const nameSlug = slugify(displayName);
  const defaultSlug = nameSlug.length >= 3 ? nameSlug : fallbackSlug;

  return (
    <div className="flex min-h-dvh flex-col bg-muted/20">
      <AppTopBar user={current} />
      <main className="flex flex-1 items-start justify-center px-4 pb-16 pt-10 sm:items-center sm:pt-0">
        <div className="w-full max-w-md rounded-lg border bg-card p-6 shadow-sm sm:p-8">
          <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">{t("subtitle")}</p>
          <CreateWorkspaceForm defaultName={defaultName} defaultSlug={defaultSlug} fallbackSlug={fallbackSlug} />
        </div>
      </main>
    </div>
  );
}
