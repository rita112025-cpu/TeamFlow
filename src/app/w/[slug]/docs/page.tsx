// =============================================================================
// /w/[slug]/docs 文件列表
// =============================================================================
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { DocsList } from "@/components/docs/docs-list";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("docs");
  return { title: t("title") };
}

export default function DocsPage() {
  return <DocsList />;
}
