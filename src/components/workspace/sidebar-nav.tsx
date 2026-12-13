// =============================================================================
// SidebarNav：側邊欄導覽連結
// - 目前所在頁面高亮（aria-current="page"）
// - 收合模式只顯示圖示，滑過顯示 Tooltip
// 新模組（文件、通知…）完成後在 NAV_ITEMS 加入對應項目即可；下方另列出進行中的專案。
// =============================================================================
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, FileText, FolderKanban, Home, Settings, Users, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

import { useProjects } from "@/hooks/queries/use-projects";

import { useWorkspace } from "./workspace-provider";

interface NavItem {
  /** 相對於 /w/[slug] 的路徑 */
  path: string;
  labelKey: string;
  icon: LucideIcon;
  /** 只在完全相同路徑時高亮（首頁、設定總覽） */
  exact?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { path: "", labelKey: "home", icon: Home, exact: true },
  { path: "/projects", labelKey: "projects", icon: FolderKanban, exact: true },
  { path: "/docs", labelKey: "docs", icon: FileText },
  { path: "/activity", labelKey: "activity", icon: Activity },
  { path: "/settings/members", labelKey: "members", icon: Users },
  { path: "/settings", labelKey: "settings", icon: Settings, exact: true },
];

interface SidebarNavProps {
  collapsed?: boolean;
  /** 點擊連結後的回呼（手機版用來關閉抽屜） */
  onNavigate?: () => void;
}

export function SidebarNav({ collapsed = false, onNavigate }: SidebarNavProps) {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const { workspace } = useWorkspace();
  const base = `/w/${workspace.slug}`;

  return (
    <nav className="grid gap-0.5" aria-label={t("main")}>
      {NAV_ITEMS.map(({ path, labelKey, icon: Icon, exact }) => {
        const href = `${base}${path}`;
        const active = exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
        const link = (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-8 items-center gap-2.5 rounded-md px-2 text-sm transition-colors",
              active
                ? "bg-sidebar-accent font-medium text-foreground"
                : "text-sidebar-foreground hover:bg-sidebar-accent/70 hover:text-foreground",
              collapsed && "justify-center px-0",
            )}
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden />
            {collapsed ? <span className="sr-only">{t(labelKey)}</span> : <span className="truncate">{t(labelKey)}</span>}
          </Link>
        );

        if (!collapsed) return link;
        return (
          <Tooltip key={href}>
            <TooltipTrigger asChild>{link}</TooltipTrigger>
            <TooltipContent side="right">{t(labelKey)}</TooltipContent>
          </Tooltip>
        );
      })}
      {!collapsed && <SidebarProjects onNavigate={onNavigate} />}
    </nav>
  );
}

/** 側邊欄下方的「進行中專案」清單，點擊直接進入專案 */
function SidebarProjects({ onNavigate }: { onNavigate?: () => void }) {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const { workspace } = useWorkspace();
  const { data: projects } = useProjects(workspace.id);
  const active = (projects ?? []).filter((project) => project.status === "active");

  if (active.length === 0) return null;

  return (
    <div className="mt-4">
      <p className="px-2 pb-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        {t("yourProjects")}
      </p>
      {active.map((project) => {
        const href = `/w/${workspace.slug}/projects/${project.id}`;
        const current = pathname === href;
        return (
          <Link
            key={project.id}
            href={href}
            onClick={onNavigate}
            aria-current={current ? "page" : undefined}
            className={cn(
              "flex h-8 items-center gap-2.5 rounded-md px-2 text-sm transition-colors",
              current
                ? "bg-sidebar-accent font-medium text-foreground"
                : "text-sidebar-foreground hover:bg-sidebar-accent/70 hover:text-foreground",
            )}
          >
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: project.color }} aria-hidden />
            <span className="truncate">{project.name}</span>
          </Link>
        );
      })}
    </div>
  );
}
