// =============================================================================
// useLocaleSwitch：切換語系
// 呼叫 setLocale Server Action 寫 cookie 後 router.refresh()，
// 讓 Server Component 以新語系重新渲染（不需整頁重新載入）。
// =============================================================================
"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";

import { setLocale } from "@/app/actions/preferences";
import type { Locale } from "@/i18n/config";

interface UseLocaleSwitch {
  locale: Locale;
  switchLocale: (next: Locale) => void;
  isPending: boolean;
}

export function useLocaleSwitch(): UseLocaleSwitch {
  const router = useRouter();
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const [isPending, startTransition] = useTransition();

  function switchLocale(next: Locale): void {
    if (next === locale) return;
    startTransition(async () => {
      const result = await setLocale(next);
      if (!result.ok) {
        toast.error(t(result.error));
        return;
      }
      router.refresh();
    });
  }

  return { locale, switchLocale, isPending };
}
