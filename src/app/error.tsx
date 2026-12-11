// =============================================================================
// 全域錯誤邊界：任何頁面拋出未處理錯誤時顯示，提供「重試」按鈕
// Error Boundary 必須是 Client Component
// =============================================================================
"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle } from "lucide-react";

import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";

interface ErrorPageProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function ErrorPage({ error, reset }: ErrorPageProps) {
  const t = useTranslations();

  useEffect(() => {
    // 記錄到瀏覽器 console，方便除錯；正式環境可改接錯誤追蹤服務
    console.error(error);
  }, [error]);

  return (
    <div className="container flex min-h-dvh items-center justify-center py-10">
      <EmptyState
        icon={AlertTriangle}
        title={t("errors.genericTitle")}
        description={t("errors.genericDesc")}
        className="w-full max-w-md"
        action={<Button onClick={reset}>{t("common.retry")}</Button>}
      />
    </div>
  );
}
