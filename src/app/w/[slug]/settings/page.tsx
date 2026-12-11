// =============================================================================
// /w/[slug]/settings 一般設定
// 內容都依「我的角色」決定能否編輯，因此整頁交給 Client Component
// =============================================================================
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { DangerZone } from "./danger-zone";
import { GeneralSettingsForm } from "./general-settings-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("settings");
  return { title: t("title") };
}

export default function GeneralSettingsPage() {
  return (
    <div className="space-y-6">
      <GeneralSettingsForm />
      <DangerZone />
    </div>
  );
}
