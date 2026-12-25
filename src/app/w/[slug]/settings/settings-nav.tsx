// =============================================================================
// SettingsNav：設定頁的分頁連結（底線樣式，目前頁面高亮）
// 手機版可橫向捲動
// =============================================================================
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

import { useWorkspace } from "@/components/workspace/workspace-provider";
import { cn } from "@/lib/utils";

const TABS = [
  { path: "", labelKey: "general", action: null },
  { path: "/members", labelKey: "members", action: null },
  { path: "/billing", labelKey: "billing", action: "viewBilling" },
] as const;

export function SettingsNav() {
  const t = useTranslations("settings.tabs");
  const pathname = usePathname();
  const { workspace, can } = useWorkspace();
  const base = `/w/${workspace.slug}/settings`;

  return (
    <nav className="-mx-4 mt-6 overflow-x-auto border-b px-4 sm:mx-0 sm:px-0" aria-label={t("label")}>
      <ul className="flex gap-5">
        {TABS.filter((tab) => tab.action === null || can(tab.action)).map(({ path, labelKey }) => {
          const href = `${base}${path}`;
          const active = pathname === href;
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "-mb-px inline-flex h-10 items-center whitespace-nowrap border-b-2 text-sm transition-colors",
                  active
                    ? "border-primary font-medium text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {t(labelKey)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
