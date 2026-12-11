// =============================================================================
// /w/[slug]/settings 設定區版型：標題 + 分頁導覽（一般 / 成員）
// 第 7 步會加入「帳單」分頁
// =============================================================================
import { getTranslations } from "next-intl/server";

import { PageHeader } from "@/components/shared/page-header";

import { SettingsNav } from "./settings-nav";

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations("settings");

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-8 sm:py-10">
      <PageHeader title={t("title")} description={t("description")} />
      <SettingsNav />
      <div className="mt-6">{children}</div>
    </div>
  );
}
