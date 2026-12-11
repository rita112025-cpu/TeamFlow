// =============================================================================
// WorkspaceSwitcher：側邊欄頂部的 workspace 切換選單
// 列出我加入的所有 workspace，最下方「建立新的 workspace」
// =============================================================================
"use client";

import Link from "next/link";
import { Check, ChevronsUpDown, Plus } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

import { WorkspaceLogo } from "./workspace-logo";
import { useWorkspace } from "./workspace-provider";

export function WorkspaceSwitcher({ collapsed = false }: { collapsed?: boolean }) {
  const t = useTranslations("nav");
  const { workspace, workspaces } = useWorkspace();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm font-medium transition-colors hover:bg-sidebar-accent",
          collapsed && "justify-center px-0",
        )}
        aria-label={t("switchWorkspace")}
      >
        <WorkspaceLogo name={workspace.name} logoUrl={workspace.logo_url} />
        {!collapsed && (
          <>
            <span className="flex-1 truncate">{workspace.name}</span>
            <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          </>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel>{t("workspaces")}</DropdownMenuLabel>
        {workspaces.map((item) => (
          <DropdownMenuItem key={item.id} asChild>
            <Link href={`/w/${item.slug}`}>
              <WorkspaceLogo name={item.name} logoUrl={item.logo_url} className="h-5 w-5 text-[10px]" />
              <span className="flex-1 truncate">{item.name}</span>
              {item.id === workspace.id && <Check className="text-primary" />}
            </Link>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/onboarding?new=1">
            <Plus />
            {t("createWorkspace")}
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
