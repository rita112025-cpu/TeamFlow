// =============================================================================
// TaskDocs：連結到這個任務的文件（反向連結，唯讀）
// 文件裡用 / 連結任務後，儲存時會寫入 doc_task_links，這裡就能看到。沒有連結時不顯示。
// =============================================================================
"use client";

import Link from "next/link";
import { FileText } from "lucide-react";
import { useTranslations } from "next-intl";

import { useWorkspace } from "@/components/workspace/workspace-provider";
import { useTaskDocs } from "@/hooks/queries/use-docs";

export function TaskDocs({ taskId }: { taskId: string }) {
  const t = useTranslations("docs");
  const { workspace } = useWorkspace();
  const { data: docs } = useTaskDocs(taskId);

  if (!docs?.length) return null;

  return (
    <section aria-labelledby="task-docs-heading">
      <h3 id="task-docs-heading" className="mb-2 flex items-center gap-1.5 text-sm font-medium">
        <FileText className="h-3.5 w-3.5" />
        {t("linkedDocs")}
      </h3>
      <ul className="grid gap-1">
        {docs.map((doc) => (
          <li key={doc.id}>
            <Link
              href={`/w/${workspace.slug}/docs/${doc.id}`}
              className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent"
            >
              <span aria-hidden>{doc.icon ?? "📄"}</span>
              <span className="truncate">{doc.title}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
