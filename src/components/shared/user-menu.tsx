// =============================================================================
// UserMenu：右上角使用者選單
// 內容：名稱 / Email、主題、語言、登出
// 登出用隱藏表單 POST 到 /auth/signout（不用 <Link>，避免 prefetch 誤登出）
// =============================================================================
"use client";

import { useRef } from "react";
import { Check, Languages, LogOut, SunMoon } from "lucide-react";
import { useTheme } from "next-themes";
import { useTranslations } from "next-intl";

import { THEME_OPTIONS } from "@/components/shared/theme-toggle";
import { UserAvatar } from "@/components/shared/user-avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useLocaleSwitch } from "@/hooks/use-locale-switch";
import { localeLabels, locales } from "@/i18n/config";
import { cn } from "@/lib/utils";

interface UserMenuProps {
  name: string | null;
  email: string;
  avatarUrl: string | null;
  /** 在頭貼旁顯示名稱（側邊欄底部使用） */
  showName?: boolean;
}

export function UserMenu({ name, email, avatarUrl, showName = false }: UserMenuProps) {
  const t = useTranslations("common");
  const { theme, setTheme } = useTheme();
  const { locale, switchLocale } = useLocaleSwitch();
  const signOutFormRef = useRef<HTMLFormElement>(null);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          className={cn(
            "flex min-w-0 items-center gap-2 transition-colors disabled:pointer-events-none",
            showName
              ? "flex-1 rounded-md px-1.5 py-1 text-left hover:bg-sidebar-accent"
              : "rounded-full hover:opacity-80",
          )}
          aria-label={t("account")}
        >
          <UserAvatar name={name ?? email} avatarUrl={avatarUrl} />
          {showName && <span className="truncate text-sm">{name ?? email}</span>}
        </DropdownMenuTrigger>
        <DropdownMenuContent align={showName ? "start" : "end"} side={showName ? "top" : "bottom"} className="w-60">
          <DropdownMenuLabel className="font-normal">
            <p className="truncate text-sm font-medium text-foreground">{name ?? email}</p>
            <p className="truncate text-xs text-muted-foreground">{email}</p>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />

          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <SunMoon />
              {t("theme")}
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              {THEME_OPTIONS.map((option) => (
                <DropdownMenuItem key={option} onSelect={() => setTheme(option)}>
                  {t(`themes.${option}`)}
                  {theme === option && <Check className="ml-auto" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>

          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <Languages />
              {t("language")}
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              {locales.map((item) => (
                <DropdownMenuItem key={item} onSelect={() => switchLocale(item)}>
                  {localeLabels[item]}
                  {locale === item && <Check className="ml-auto" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>

          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => signOutFormRef.current?.requestSubmit()}>
            <LogOut />
            {t("signOut")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <form ref={signOutFormRef} action="/auth/signout" method="post" className="hidden" />
    </>
  );
}
