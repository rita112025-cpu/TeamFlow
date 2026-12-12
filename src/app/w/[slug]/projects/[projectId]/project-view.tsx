// =============================================================================
// ProjectView：專案頁主體
// -----------------------------------------------------------------------------
// 1. 查詢看板欄位、任務、標籤、成員 → 放進 ProjectProvider
// 2. 標題列（專案名稱、封存狀態、新增任務、專案選單）
// 3. 工具列（視圖切換、搜尋、篩選、排序）
// 4. 依 ?view= 顯示 Board / List / Calendar / Timeline
// 5. ?task= 有值時開啟任務詳情面板
// =============================================================================
"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, Archive, Plus } from "lucide-react";
import { useTranslations } from "next-intl";

import { ProjectMenu } from "@/components/projects/project-menu";
import { EmptyState } from "@/components/shared/empty-state";
import { BoardView } from "@/components/tasks/board-view";
import { CalendarView } from "@/components/tasks/calendar-view";
import { CreateTaskDialog, type CreateTaskDefaults } from "@/components/tasks/create-task-dialog";
import { ListView } from "@/components/tasks/list-view";
import { ProjectProvider } from "@/components/tasks/project-context";
import { TaskDetailSheet } from "@/components/tasks/task-detail-sheet";
import { TASK_VIEWS, TaskToolbar, type TaskView } from "@/components/tasks/task-toolbar";
import { TimelineView } from "@/components/tasks/timeline-view";
import { BoardSkeleton, ListSkeleton } from "@/components/tasks/view-skeletons";
import { PresenceAvatars } from "@/components/shared/presence-avatars";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { usePresence, usePresenceLocation } from "@/components/workspace/presence-provider";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import { useMembers } from "@/hooks/queries/use-members";
import { useProject, type Project } from "@/hooks/queries/use-projects";
import { useLabels, useStatuses, useTasks } from "@/hooks/queries/use-tasks";
import { useProjectRealtime } from "@/hooks/use-project-realtime";
import { useTaskFilterStore } from "@/stores/task-filter-store";

function isTaskView(value: string | null): value is TaskView {
  return !!value && (TASK_VIEWS as readonly string[]).includes(value);
}

export function ProjectView({ initialProject }: { initialProject: Project }) {
  const t = useTranslations();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { workspace, can } = useWorkspace();

  const { data: project = initialProject } = useProject(initialProject.id, initialProject);
  const statusesQuery = useStatuses(project.id);
  const tasksQuery = useTasks(project.id);
  const labelsQuery = useLabels(workspace.id);
  const membersQuery = useMembers(workspace.id);

  // 即時同步別人的變更，並回報自己正在看這個專案 / 任務
  useProjectRealtime(project.id, workspace.id);
  const taskIdParam = searchParams.get("task");
  usePresenceLocation(project.id, taskIdParam);
  const { viewers } = usePresence();

  const [createOpen, setCreateOpen] = useState(false);
  const [createDefaults, setCreateDefaults] = useState<CreateTaskDefaults>();

  // 篩選條件存在 localStorage，掛載後才讀回（見 task-filter-store）
  useEffect(() => {
    void useTaskFilterStore.persist.rehydrate();
  }, []);

  const rawView = searchParams.get("view");
  const view: TaskView = isTaskView(rawView) ? rawView : "board";
  const taskId = taskIdParam;

  function setView(next: TaskView): void {
    const params = new URLSearchParams(searchParams.toString());
    params.set("view", next);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }

  function openCreate(defaults?: CreateTaskDefaults): void {
    setCreateDefaults(defaults);
    setCreateOpen(true);
  }

  const archived = project.status === "archived";
  const canEdit = can("editContent") && !archived;
  const queries = [statusesQuery, tasksQuery, labelsQuery, membersQuery];
  const isLoading = queries.some((query) => query.isLoading);
  const isError = queries.some((query) => query.isError);

  return (
    <div className="flex min-h-[calc(100dvh-3rem)] flex-col md:min-h-dvh">
      {/* ---------- 標題列 ---------- */}
      <header className="flex items-center gap-3 border-b px-4 py-3 sm:px-6">
        <span
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[11px] font-semibold text-white"
          style={{ backgroundColor: project.color }}
          aria-hidden
        >
          {project.key.slice(0, 2)}
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="flex items-center gap-2 truncate text-base font-semibold">
            <span className="truncate">{project.name}</span>
            {archived && (
              <Badge variant="secondary" className="shrink-0">
                {t("projects.archivedBadge")}
              </Badge>
            )}
          </h1>
          {project.description && (
            <p className="hidden truncate text-xs text-muted-foreground sm:block">{project.description}</p>
          )}
        </div>
        <PresenceAvatars userIds={viewers({ projectId: project.id })} />
        {canEdit && (
          <Button size="sm" onClick={() => openCreate()} disabled={isLoading || isError}>
            <Plus />
            <span className="hidden sm:inline">{t("tasks.new")}</span>
          </Button>
        )}
        <ProjectMenu project={project} redirectOnDelete />
      </header>

      {archived && (
        <Alert className="mx-4 mt-4 w-auto sm:mx-6">
          <Archive />
          <p>{t("projects.archivedNotice")}</p>
        </Alert>
      )}

      {/* ---------- 內容 ---------- */}
      <div className="flex min-h-0 flex-1 flex-col gap-4 px-4 py-4 sm:px-6">
        {isError ? (
          <EmptyState
            icon={AlertTriangle}
            title={t("errors.genericTitle")}
            description={t("errors.genericDesc")}
            action={
              <Button onClick={() => queries.forEach((query) => void query.refetch())}>{t("common.retry")}</Button>
            }
          />
        ) : isLoading || !statusesQuery.data || !tasksQuery.data || !labelsQuery.data || !membersQuery.data ? (
          <div role="status" aria-live="polite">
            {view === "board" ? <BoardSkeleton /> : <ListSkeleton />}
          </div>
        ) : (
          <ProjectProvider
            project={project}
            statuses={statusesQuery.data}
            tasks={tasksQuery.data}
            labels={labelsQuery.data}
            members={membersQuery.data}
            canEdit={canEdit}
          >
            <TaskToolbar view={view} onViewChange={setView} />
            <div className="min-h-0 flex-1">
              {view === "board" && <BoardView onCreate={openCreate} />}
              {view === "list" && <ListView onCreate={openCreate} />}
              {view === "calendar" && <CalendarView onCreate={openCreate} />}
              {view === "timeline" && <TimelineView onCreate={openCreate} />}
            </div>
            {canEdit && <CreateTaskDialog open={createOpen} onOpenChange={setCreateOpen} defaults={createDefaults} />}
            <TaskDetailSheet taskId={taskId} />
          </ProjectProvider>
        )}
      </div>
    </div>
  );
}
