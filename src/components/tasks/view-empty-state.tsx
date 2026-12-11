// =============================================================================
// ViewEmptyState：視圖沒有任務可顯示時的空狀態
// - 專案還沒有任何任務 → 引導建立第一個任務
// - 有任務但被篩選掉 → 提供「清除篩選」
// =============================================================================
"use client";

import { ClipboardList, SearchX } from "lucide-react";
import { useTranslations } from "next-intl";

import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { useTaskFilters } from "@/stores/task-filter-store";

import { useProjectContext } from "./project-context";

export function ViewEmptyState({ totalTopLevel, onCreate }: { totalTopLevel: number; onCreate: () => void }) {
  const t = useTranslations("tasks");
  const { project, canEdit } = useProjectContext();
  const { resetFilters } = useTaskFilters(project.id);

  if (totalTopLevel === 0) {
    return (
      <EmptyState
        icon={ClipboardList}
        title={t("emptyTitle")}
        description={canEdit ? t("emptyDesc") : t("emptyDescReadOnly")}
        action={canEdit ? <Button onClick={onCreate}>{t("new")}</Button> : undefined}
      />
    );
  }

  return (
    <EmptyState
      icon={SearchX}
      title={t("noMatchTitle")}
      description={t("noMatchDesc")}
      action={
        <Button variant="outline" onClick={resetFilters}>
          {t("clearFilters")}
        </Button>
      }
    />
  );
}
