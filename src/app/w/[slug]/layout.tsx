// =============================================================================
// /w/[slug] Workspace 版型
// -----------------------------------------------------------------------------
// - 需要登入；用 slug 讀 workspace，RLS 會讓非成員讀不到 → 404（不洩漏是否存在）
// - 一次查好：目前 workspace、我的角色、我加入的所有 workspace，
//   透過 WorkspaceProvider 提供給所有子頁面
// - 記錄為「上次使用的 workspace」，下次登入直接進來
// =============================================================================
import { notFound } from "next/navigation";

import { AppShell } from "@/components/workspace/app-shell";
import { WorkspaceProvider, type WorkspaceSummary } from "@/components/workspace/workspace-provider";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

interface WorkspaceLayoutProps {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}

export default async function WorkspaceLayout({ children, params }: WorkspaceLayoutProps) {
  const { slug } = await params;
  const current = await requireUser(`/w/${slug}`);
  const supabase = await createClient();

  const { data: workspace, error } = await supabase
    .from("workspaces")
    .select("id, name, slug, logo_url, plan, owner_id")
    .eq("slug", slug)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!workspace) notFound();

  // 我的角色與我加入的所有 workspace 互不相依，平行查詢
  const [membershipResult, allResult] = await Promise.all([
    supabase
      .from("workspace_members")
      .select("role")
      .eq("workspace_id", workspace.id)
      .eq("user_id", current.id)
      .maybeSingle(),
    supabase
      .from("workspace_members")
      .select("workspace:workspaces(id, name, slug, logo_url)")
      .eq("user_id", current.id)
      .order("joined_at", { ascending: true }),
  ]);

  if (membershipResult.error) throw new Error(membershipResult.error.message);
  if (allResult.error) throw new Error(allResult.error.message);
  if (!membershipResult.data) notFound();

  const workspaces: WorkspaceSummary[] = (allResult.data ?? []).flatMap((row) =>
    row.workspace ? [row.workspace] : [],
  );

  if (current.profile.last_workspace_id !== workspace.id) {
    const { error: updateError } = await supabase
      .from("profiles")
      .update({ last_workspace_id: workspace.id })
      .eq("id", current.id);
    if (updateError) console.error("更新 last_workspace_id 失敗", updateError.message);
  }

  return (
    <WorkspaceProvider
      workspace={workspace}
      role={membershipResult.data.role}
      workspaces={workspaces}
      user={{
        id: current.id,
        email: current.email,
        full_name: current.profile.full_name,
        avatar_url: current.profile.avatar_url,
      }}
    >
      <AppShell>{children}</AppShell>
    </WorkspaceProvider>
  );
}
