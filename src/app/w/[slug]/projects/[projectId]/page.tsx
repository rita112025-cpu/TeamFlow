// =============================================================================
// /w/[slug]/projects/[projectId] 專案頁（看板 / 列表 / 行事曆 / 時間軸）
// -----------------------------------------------------------------------------
// 伺服器端先確認專案存在且屬於這個 workspace（RLS 擋掉非成員 → 404），
// 再把專案資料交給 Client Component 當作初始資料，避免首屏閃爍。
// ?view= 決定視圖、?task= 開啟任務詳情。
// =============================================================================
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { createClient } from "@/lib/supabase/server";

import { ProjectView } from "./project-view";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface ProjectPageProps {
  params: Promise<{ slug: string; projectId: string }>;
}

async function getProject(slug: string, projectId: string) {
  // 格式不對直接 404，避免 Postgres 拋出 uuid 轉型錯誤
  if (!UUID_PATTERN.test(projectId)) return null;

  const { data, error } = await (await createClient())
    .from("projects")
    .select("*, workspace:workspaces!inner(slug)")
    .eq("id", projectId)
    .eq("workspace.slug", slug)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;

  const { workspace: _workspace, ...project } = data;
  return project;
}

export async function generateMetadata({ params }: ProjectPageProps): Promise<Metadata> {
  const { slug, projectId } = await params;
  const project = await getProject(slug, projectId);
  return { title: project?.name };
}

export default async function ProjectPage({ params }: ProjectPageProps) {
  const { slug, projectId } = await params;
  const project = await getProject(slug, projectId);
  if (!project) notFound();

  return <ProjectView initialProject={project} />;
}
