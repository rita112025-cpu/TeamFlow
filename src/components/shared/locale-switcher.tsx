// =============================================================================
// LocaleSwitcher：語言切換按鈕（登入頁右上角等未登入情境使用）
// 已登入的情境改用 UserMenu 裡的語言子選單
// =============================================================================
"use client";

import { Languages } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useLocaleSwitch } from "@/hooks/use-locale-switch";
import { isLocale, localeLabels, locales } from "@/i18n/config";

export function LocaleSwitcher() {
  const t = useTranslations("common");
  const { locale, switchLocale, isPending } = useLocaleSwitch();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t("language")} disabled={isPending}>
          <Languages />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup value={locale} onValueChange={(value) => isLocale(value) && switchLocale(value)}>
          {locales.map((item) => (
            <DropdownMenuRadioItem key={item} value={item}>
              {localeLabels[item]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
