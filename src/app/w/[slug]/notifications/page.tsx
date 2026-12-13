// =============================================================================
// /w/[slug]/notifications 通知頁
// =============================================================================
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { NotificationsInbox } from "@/components/notifications/notifications-inbox";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("notifications");
  return { title: t("title") };
}

export default function NotificationsPage() {
  return <NotificationsInbox />;
}
