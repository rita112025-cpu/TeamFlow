// =============================================================================
// AppShell：Workspace 內所有頁面的外框
// -----------------------------------------------------------------------------
// 桌機（≥ md）：左側固定側邊欄，可收合成只剩圖示（狀態存在 localStorage）
// 手機（< md）：頂部列 + 漢堡按鈕，點開從左側滑出抽屜
// =============================================================================
"use client";

import { useEffect } from "react";
import { Menu, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useTranslations } from "next-intl";

import { NotificationBell } from "@/components/notifications/notification-bell";
import { NotificationRealtime } from "@/components/notifications/notification-realtime";
import { UserMenu } from "@/components/shared/user-menu";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useUiStore } from "@/stores/ui-store";

import { PresenceProvider } from "./presence-provider";
import { SidebarNav } from "./sidebar-nav";
import { WorkspaceLogo } from "./workspace-logo";
import { useWorkspace } from "./workspace-provider";
import { WorkspaceSwitcher } from "./workspace-switcher";

export function AppShell({ children }: { children: React.ReactNode }) {
  const t = useTranslations("nav");
  const { workspace, user } = useWorkspace();
  const { sidebarCollapsed, toggleSidebar, mobileNavOpen, setMobileNavOpen } = useUiStore();

  // 掛載後才從 localStorage 讀回收合狀態（見 ui-store 的 skipHydration 說明）
  useEffect(() => {
    void useUiStore.persist.rehydrate();
  }, []);

  const userMenu = (
    <UserMenu
      name={user.full_name}
      email={user.email}
      avatarUrl={user.avatar_url}
      showName={!sidebarCollapsed}
    />
  );

  return (
    <PresenceProvider>
    <NotificationRealtime />
    <div className="flex min-h-dvh">
      {/* ---------- 桌機側邊欄 ---------- */}
      <aside
        className={cn(
          "sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-sidebar-border bg-sidebar transition-[width] duration-200 md:flex",
          sidebarCollapsed ? "w-14" : "w-60",
        )}
      >
        <div className={cn("flex gap-1 p-2", sidebarCollapsed ? "flex-col items-center px-1.5" : "items-center")}>
          <div className={cn(!sidebarCollapsed && "min-w-0 flex-1")}>
            <WorkspaceSwitcher collapsed={sidebarCollapsed} />
          </div>
          <NotificationBell />
        </div>
        <div className={cn("flex-1 overflow-y-auto px-2 py-2 scrollbar-thin", sidebarCollapsed && "px-1.5")}>
          <SidebarNav collapsed={sidebarCollapsed} />
        </div>
        <div
          className={cn(
            "flex items-center gap-1 border-t border-sidebar-border p-2",
            sidebarCollapsed ? "flex-col" : "justify-between",
          )}
        >
          {userMenu}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                onClick={toggleSidebar}
                aria-label={sidebarCollapsed ? t("expandSidebar") : t("collapseSidebar")}
              >
                {sidebarCollapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
              </Button>
            </TooltipTrigger>
            <TooltipContent side="right">{sidebarCollapsed ? t("expandSidebar") : t("collapseSidebar")}</TooltipContent>
          </Tooltip>
        </div>
      </aside>

      {/* ---------- 手機抽屜 ---------- */}
      <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
        <SheetContent side="left" className="bg-sidebar p-0" hideClose>
          <SheetTitle className="sr-only">{t("main")}</SheetTitle>
          <div className="p-2">
            <WorkspaceSwitcher />
          </div>
          <div className="flex-1 overflow-y-auto px-2 py-2">
            <SidebarNav onNavigate={() => setMobileNavOpen(false)} />
          </div>
          <div className="border-t border-sidebar-border p-2">
            <UserMenu name={user.full_name} email={user.email} avatarUrl={user.avatar_url} showName />
          </div>
        </SheetContent>
      </Sheet>

      {/* ---------- 主內容 ---------- */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-12 items-center gap-2 border-b bg-background/90 px-3 backdrop-blur md:hidden">
          <Button variant="ghost" size="icon" onClick={() => setMobileNavOpen(true)} aria-label={t("openMenu")}>
            <Menu />
          </Button>
          <WorkspaceLogo name={workspace.name} logoUrl={workspace.logo_url} className="h-5 w-5 text-[10px]" />
          <span className="truncate text-sm font-medium">{workspace.name}</span>
          <div className="ml-auto">
            <NotificationBell />
          </div>
        </header>
        <main className="flex-1">{children}</main>
      </div>
    </div>
    </PresenceProvider>
  );
}
