// =============================================================================
// /w/[slug]/activity 活動紀錄
// =============================================================================
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { ActivityFeed } from "@/components/activity/activity-feed";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("feed");
  return { title: t("title") };
}

export default function ActivityPage() {
  return <ActivityFeed />;
}
