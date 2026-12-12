// =============================================================================
// BoardView：Kanban 看板（dnd-kit）
// -----------------------------------------------------------------------------
// 拖拉流程（多欄位排序的標準作法）：
//   1. dragStart：把目前「欄位 → 任務 id 陣列」複製一份到暫存 state
//   2. dragOver：拖到另一欄時，即時把任務移到暫存的目標欄位（畫面先反應）
//   3. dragEnd：依暫存結果算出目標欄位與前後鄰居，
//      新 position = 前後兩張卡片 position 的中間值（只更新被拖的那一筆）
// 操作方式：滑鼠 / 觸控（長按 200ms）/ 鍵盤（Tab 選卡片，Space 拿起、方向鍵移動、Space 放下）
// Viewer 或已封存專案：不能拖拉，只能點開查看
// =============================================================================
"use client";

import { useMemo, useRef, useState } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import { useCreateTask, type Task, type TaskStatus } from "@/hooks/queries/use-tasks";
import { toErrorKey } from "@/lib/app-error";
import { computeDropPlacement } from "@/lib/tasks";
import { positionBetween } from "@/lib/utils";
import { hasActiveFilters, useTaskFilters } from "@/stores/task-filter-store";

import type { CreateTaskDefaults } from "./create-task-dialog";
import { useProjectContext } from "./project-context";
import { DeleteStatusDialog, StatusDialog } from "./status-dialog";
import { StatusIcon, useStatusName } from "./task-atoms";
import { TaskCard } from "./task-card";
import { useTaskActions } from "./use-task-actions";
import { useVisibleTasks, type SubtaskProgress } from "./use-visible-tasks";

const COLUMN_PREFIX = "column:";
type ColumnItems = Record<string, string[]>;

export function BoardView({ onCreate }: { onCreate: (defaults?: CreateTaskDefaults) => void }) {
  const t = useTranslations("board");
  const { can } = useWorkspace();
  const { project, statuses, tasks, canEdit } = useProjectContext();
  const { filters } = useTaskFilters(project.id);
  const { visibleTasks, subtaskProgress } = useVisibleTasks({ forceManualSort: true });
  const { update, updateMany } = useTaskActions();

  const [dragItems, setDragItems] = useState<ColumnItems | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const dragOrigin = useRef<string | null>(null);
  const [statusDialog, setStatusDialog] = useState<{ open: boolean; status?: TaskStatus }>({ open: false });
  const [deleting, setDeleting] = useState<TaskStatus | null>(null);

  const taskById = useMemo(() => new Map(visibleTasks.map((task) => [task.id, task])), [visibleTasks]);

  // 依欄位分組（已依 position 排序）
  const grouped = useMemo<ColumnItems>(() => {
    const result: ColumnItems = Object.fromEntries(statuses.map((status) => [status.id, [] as string[]]));
    for (const task of visibleTasks) result[task.status_id]?.push(task.id);
    return result;
  }, [statuses, visibleTasks]);

  const items = dragItems ?? grouped;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      // Enter 留給「開啟任務」，鍵盤拖拉只用 Space
      keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space", "Enter"] },
    }),
  );

  function findColumn(id: string, source: ColumnItems): string | undefined {
    if (id.startsWith(COLUMN_PREFIX)) return id.slice(COLUMN_PREFIX.length);
    return Object.keys(source).find((columnId) => source[columnId]?.includes(id));
  }

  function handleDragStart({ active }: DragStartEvent): void {
    setActiveId(String(active.id));
    setDragItems(grouped);
    dragOrigin.current = findColumn(String(active.id), grouped) ?? null;
  }

  function handleDragOver({ active, over }: DragOverEvent): void {
    if (!over || !dragItems) return;
    const activeKey = String(active.id);
    const overKey = String(over.id);
    const from = findColumn(activeKey, dragItems);
    const to = findColumn(overKey, dragItems);
    if (!from || !to || from === to) return;

    // 跨欄：從原欄移除，插入目標欄（插在 over 卡片的位置；拖到欄位空白處則放最後）
    setDragItems((current) => {
      if (!current) return current;
      const source = (current[from] ?? []).filter((id) => id !== activeKey);
      const target = [...(current[to] ?? [])];
      const overIndex = target.indexOf(overKey);
      target.splice(overIndex >= 0 ? overIndex : target.length, 0, activeKey);
      return { ...current, [from]: source, [to]: target };
    });
  }

  function handleDragEnd({ active, over }: DragEndEvent): void {
    const activeKey = String(active.id);
    const current = dragItems;
    setActiveId(null);
    setDragItems(null);
    if (!over || !current) return;

    const column = findColumn(activeKey, current);
    if (!column) return;

    // 同欄內換位置
    let ordered = current[column] ?? [];
    const overKey = String(over.id);
    if (!overKey.startsWith(COLUMN_PREFIX) && ordered.includes(overKey) && overKey !== activeKey) {
      ordered = arrayMove(ordered, ordered.indexOf(activeKey), ordered.indexOf(overKey));
    }

    const task = taskById.get(activeKey);
    if (!task) return;
    const index = ordered.indexOf(activeKey);
    const sameColumn = column === dragOrigin.current;
    if (sameColumn && (grouped[column] ?? []).indexOf(activeKey) === index) return;

    // 以完整欄位（含被篩選隱藏的任務）計算位置，避免取消篩選後順序跑掉
    const fullColumn = tasks
      .filter((item) => !item.parent_id && item.status_id === column && item.id !== activeKey)
      .sort((a, b) => a.position - b.position);
    const placement = computeDropPlacement(
      fullColumn,
      activeKey,
      index > 0 ? (ordered[index - 1] ?? null) : null,
      ordered[index + 1] ?? null,
    );
    const statusPatch = sameColumn ? {} : { status_id: column };

    if (placement.kind === "single") {
      update(task, { ...statusPatch, position: placement.position });
      return;
    }
    // 精度用完：整欄重新編號，只送出 position 有變的任務（一次 mutation，失敗只提示一次）
    const byId = new Map(fullColumn.map((item) => [item.id, item]));
    updateMany(
      placement.positions.flatMap(({ id, position }) => {
        if (id === activeKey) return [{ id, patch: { ...statusPatch, position } }];
        return byId.get(id)?.position === position ? [] : [{ id, patch: { position } }];
      }),
    );
  }

  const activeTask = activeId ? taskById.get(activeId) : undefined;

  return (
    <>
      {hasActiveFilters(filters) && (
        <p className="mb-2 text-xs text-muted-foreground">{t("filteredNotice")}</p>
      )}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={() => {
          setActiveId(null);
          setDragItems(null);
        }}
        accessibility={{
          screenReaderInstructions: { draggable: t("dragInstructions") },
        }}
      >
        <div className="-mx-4 flex h-full snap-x gap-3 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6 scrollbar-thin">
          {statuses.map((status) => (
            <BoardColumn
              key={status.id}
              status={status}
              taskIds={items[status.id] ?? []}
              taskById={taskById}
              subtaskProgress={subtaskProgress}
              canEdit={canEdit}
              canManage={can("manageProjects") && canEdit}
              onCreate={onCreate}
              onEdit={() => setStatusDialog({ open: true, status })}
              onDelete={() => setDeleting(status)}
            />
          ))}

          {can("manageProjects") && canEdit && (
            <button
              type="button"
              onClick={() => setStatusDialog({ open: true })}
              className="flex h-10 w-64 shrink-0 snap-start items-center justify-center gap-1.5 rounded-lg border border-dashed text-sm text-muted-foreground transition-colors hover:border-muted-foreground/40 hover:bg-accent/40 hover:text-foreground"
            >
              <Plus className="h-4 w-4" />
              {t("addColumn")}
            </button>
          )}
        </div>

        <DragOverlay dropAnimation={{ duration: 180, easing: "cubic-bezier(0.2, 0, 0, 1)" }}>
          {activeTask && <TaskCard task={activeTask} subtasks={subtaskProgress.get(activeTask.id)} overlay />}
        </DragOverlay>
      </DndContext>

      <StatusDialog
        open={statusDialog.open}
        status={statusDialog.status}
        onOpenChange={(open) => setStatusDialog((current) => ({ ...current, open }))}
      />
      <DeleteStatusDialog status={deleting} onOpenChange={(open) => !open && setDeleting(null)} />
    </>
  );
}

interface BoardColumnProps {
  status: TaskStatus;
  taskIds: string[];
  taskById: Map<string, Task>;
  subtaskProgress: Map<string, SubtaskProgress>;
  canEdit: boolean;
  canManage: boolean;
  onCreate: (defaults?: CreateTaskDefaults) => void;
  onEdit: () => void;
  onDelete: () => void;
}

function BoardColumn({
  status,
  taskIds,
  taskById,
  subtaskProgress,
  canEdit,
  canManage,
  onCreate,
  onEdit,
  onDelete,
}: BoardColumnProps) {
  const t = useTranslations("board");
  const statusName = useStatusName();
  // 欄位本身也是 drop 目標，空欄位才放得進去
  const { setNodeRef, isOver } = useDroppable({ id: `${COLUMN_PREFIX}${status.id}`, disabled: !canEdit });

  return (
    <section
      className="flex max-h-full w-[85vw] max-w-[18rem] shrink-0 snap-start flex-col rounded-lg bg-muted/40 sm:w-72"
      aria-label={statusName(status)}
    >
      <header className="flex items-center gap-2 px-3 pb-1 pt-2.5">
        <StatusIcon status={status} />
        <h2 className="truncate text-sm font-medium">{statusName(status)}</h2>
        <span className="text-xs text-muted-foreground">{taskIds.length}</span>
        <div className="ml-auto flex items-center">
          {canEdit && (
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => onCreate({ statusId: status.id })}
              aria-label={t("addTaskTo", { column: statusName(status) })}
            >
              <Plus />
            </Button>
          )}
          {canManage && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="h-7 w-7" aria-label={t("columnActions")}>
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={onEdit}>
                  <Pencil />
                  {t("editColumn")}
                </DropdownMenuItem>
                <DropdownMenuItem destructive onSelect={onDelete}>
                  <Trash2 />
                  {t("deleteColumn")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </header>

      <SortableContext items={taskIds} strategy={verticalListSortingStrategy}>
        <div
          ref={setNodeRef}
          className={`flex min-h-[4rem] flex-1 flex-col gap-2 overflow-y-auto p-2 transition-colors scrollbar-thin ${
            isOver ? "bg-primary/5" : ""
          }`}
        >
          {taskIds.map((id) => {
            const task = taskById.get(id);
            return task ? (
              <SortableTaskCard key={id} task={task} subtasks={subtaskProgress.get(id)} disabled={!canEdit} />
            ) : null;
          })}
          {taskIds.length === 0 && (
            <p className="py-6 text-center text-xs text-muted-foreground">{t("emptyColumn")}</p>
          )}
        </div>
      </SortableContext>

      {canEdit && <QuickAdd status={status} />}
    </section>
  );
}

function SortableTaskCard({ task, subtasks, disabled }: { task: Task; subtasks?: SubtaskProgress; disabled: boolean }) {
  const t = useTranslations("board");
  const { openTask, project } = useProjectContext();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
    disabled,
  });

  return (
    <TaskCard
      ref={setNodeRef}
      task={task}
      subtasks={subtasks}
      placeholder={isDragging}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      {...attributes}
      {...listeners}
      role="button"
      tabIndex={0}
      aria-roledescription={disabled ? undefined : t("draggableCard")}
      aria-label={`${project.key}-${task.number} ${task.title}`}
      onClick={() => openTask(task.id)}
      onKeyDown={(event) => {
        if (event.key === "Enter" && !isDragging) {
          event.preventDefault();
          openTask(task.id);
          return;
        }
        listeners?.onKeyDown?.(event);
      }}
    />
  );
}

/** 欄位底部的快速新增：輸入標題按 Enter 直接建立，可連續輸入 */
function QuickAdd({ status }: { status: TaskStatus }) {
  const t = useTranslations();
  const { project, tasks } = useProjectContext();
  const createTask = useCreateTask(project.id);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState("");

  function submit(): void {
    const trimmed = title.trim();
    if (!trimmed) {
      setEditing(false);
      return;
    }
    // 用完整任務清單找最後一張（篩選中被隱藏的也算），新任務一定排在最後
    const last = tasks
      .filter((task) => task.status_id === status.id && !task.parent_id)
      .reduce<number | null>((max, task) => (max === null || task.position > max ? task.position : max), null);
    createTask.mutate(
      { title: trimmed.slice(0, 300), status_id: status.id, position: positionBetween(last, null) },
      {
        onSuccess: () => setTitle(""),
        onError: (error) => toast.error(t(toErrorKey(error))),
      },
    );
  }

  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => setEditing(true)}
        className="m-2 mt-0 flex items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <Plus className="h-4 w-4" />
        {t("tasks.new")}
      </button>
    );
  }

  return (
    <div className="p-2 pt-0">
      <Input
        autoFocus
        value={title}
        disabled={createTask.isPending}
        onChange={(event) => setTitle(event.target.value)}
        onBlur={() => !title.trim() && setEditing(false)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            submit();
          }
          if (event.key === "Escape") {
            setTitle("");
            setEditing(false);
          }
        }}
        placeholder={t("board.quickAddPlaceholder")}
        aria-label={t("board.quickAddPlaceholder")}
        className="bg-background"
      />
    </div>
  );
}
