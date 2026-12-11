// =============================================================================
// /w/[slug]/projects 專案列表
// =============================================================================
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { ProjectsList } from "./projects-list";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("projects");
  return { title: t("title") };
}

export default function ProjectsPage() {
  return <ProjectsList />;
}
