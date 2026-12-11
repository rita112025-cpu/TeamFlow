// =============================================================================
// 404 頁面：路徑不存在，或資料不存在 / 無權限時呼叫 notFound()
// =============================================================================
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { FileQuestion } from "lucide-react";

import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";

export default async function NotFound() {
  const t = await getTranslations();

  return (
    <div className="container flex min-h-dvh items-center justify-center py-10">
      <EmptyState
        icon={FileQuestion}
        title={t("errors.notFoundTitle")}
        description={t("errors.notFoundDesc")}
        className="w-full max-w-md"
        action={
          <Button asChild>
            <Link href="/">{t("common.backHome")}</Link>
          </Button>
        }
      />
    </div>
  );
}
