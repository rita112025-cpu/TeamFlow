// =============================================================================
// /w/[slug]/settings/billing 帳單頁
// 只有 Admin 以上能看；其他角色直接開網址 → 404（不洩漏頁面存在）
// =============================================================================
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

import { BillingOverview } from "./billing-overview";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("billing");
  return { title: t("title") };
}

export default async function BillingPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const current = await requireUser(`/w/${slug}/settings/billing`);
  const supabase = await createClient();

  const { data: workspace, error } = await supabase.from("workspaces").select("id").eq("slug", slug).maybeSingle();
  if (error) throw new Error(error.message);
  if (!workspace) notFound();

  const { data: member, error: memberError } = await supabase
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", workspace.id)
    .eq("user_id", current.id)
    .maybeSingle();
  if (memberError) throw new Error(memberError.message);
  if (!member || !can(member.role, "viewBilling")) notFound();

  return <BillingOverview />;
}
