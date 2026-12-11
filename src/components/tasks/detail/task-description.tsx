// =============================================================================
// TaskDescription：任務說明（Markdown）
// 預覽模式顯示渲染後內容，點擊進入編輯；編輯時可切換「編輯 / 預覽」
// Ctrl / ⌘ + Enter 儲存、Esc 取消
// =============================================================================
"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";

import { Markdown } from "@/components/shared/markdown";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import type { Task } from "@/hooks/queries/use-tasks";

import { useTaskActions } from "../use-task-actions";

const MAX_LENGTH = 50_000;

export function TaskDescription({ task, canEdit }: { task: Task; canEdit: boolean }) {
  const t = useTranslations("tasks");
  const tc = useTranslations("common");
  const { update } = useTaskActions();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(task.description);

  // 切換到其他任務時重設
  useEffect(() => {
    setEditing(false);
    setDraft(task.description);
  }, [task.id, task.description]);

  function save(): void {
    if (draft !== task.description) update(task, { description: draft.slice(0, MAX_LENGTH) });
    setEditing(false);
  }

  if (!editing) {
    if (!task.description) {
      return canEdit ? (
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="w-full rounded-md border border-dashed px-3 py-4 text-left text-sm text-muted-foreground transition-colors hover:border-muted-foreground/40 hover:bg-accent/40"
        >
          {t("addDescription")}
        </button>
      ) : (
        <p className="text-sm text-muted-foreground">{t("noDescription")}</p>
      );
    }
    return (
      <div
        className={canEdit ? "-mx-2 cursor-text rounded-md px-2 py-1 transition-colors hover:bg-accent/40" : undefined}
        onClick={(event) => {
          // 點連結時不要進入編輯
          if (canEdit && !(event.target as HTMLElement).closest("a")) setEditing(true);
        }}
      >
        <Markdown content={task.description} />
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <Tabs defaultValue="write">
        <TabsList className="h-8">
          <TabsTrigger value="write" className="text-xs">
            {t("write")}
          </TabsTrigger>
          <TabsTrigger value="preview" className="text-xs">
            {t("preview")}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="write" className="mt-2">
          <Textarea
            autoFocus
            value={draft}
            maxLength={MAX_LENGTH}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) save();
              if (event.key === "Escape") {
                setDraft(task.description);
                setEditing(false);
              }
            }}
            rows={10}
            className="font-mono text-[13px]"
            placeholder={t("descriptionPlaceholder")}
            aria-label={t("fields.description")}
          />
          <p className="mt-1 text-[11px] text-muted-foreground">{t("markdownHint")}</p>
        </TabsContent>
        <TabsContent value="preview" className="mt-2 min-h-[10rem] rounded-md border p-3">
          {draft ? <Markdown content={draft} /> : <p className="text-sm text-muted-foreground">{t("noDescription")}</p>}
        </TabsContent>
      </Tabs>
      <div className="flex justify-end gap-2">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setDraft(task.description);
            setEditing(false);
          }}
        >
          {tc("cancel")}
        </Button>
        <Button size="sm" onClick={save}>
          {tc("save")}
        </Button>
      </div>
    </div>
  );
}
