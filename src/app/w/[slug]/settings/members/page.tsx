// =============================================================================
// /w/[slug]/settings/members 成員管理
// 成員列表、角色、移除、邀請皆依角色顯示不同操作，交給 Client Component
// =============================================================================
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { MembersSettings } from "./members-settings";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("members");
  return { title: t("title") };
}

export default function MembersPage() {
  return <MembersSettings />;
}
