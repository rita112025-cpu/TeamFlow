// =============================================================================
// CalendarView：行事曆視圖（依截止日）
// -----------------------------------------------------------------------------
// 桌機：月曆格；任務可用滑鼠 / 觸控拖到其他日期改截止日（dnd-kit），點日期格的「+」建立該日任務
// 鍵盤使用者：任務條是按鈕，Enter 開啟詳情後在「截止日」欄位修改（避免 Enter 同時觸發拖拉）
// 手機：改成「議程」清單，只列出本月有任務的日期
// 沒有截止日的任務不會出現在行事曆，頂部會提示數量
// =============================================================================
"use client";

import { useMemo, useState } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  isSameMonth,
  isToday,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import { enUS, zhTW } from "date-fns/locale";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { Task } from "@/hooks/queries/use-tasks";
import { isOverdue, parseDateOnly, toDateOnly } from "@/lib/tasks";
import { cn } from "@/lib/utils";

import type { CreateTaskDefaults } from "./create-task-dialog";
import { useProjectContext } from "./project-context";
import { PriorityIcon } from "./task-atoms";
import { useTaskActions } from "./use-task-actions";
import { useVisibleTasks } from "./use-visible-tasks";

/** 每格最多直接顯示幾筆，其餘收進「+N」 */
const MAX_PER_CELL = 3;

export function CalendarView({ onCreate }: { onCreate: (defaults?: CreateTaskDefaults) => void }) {
  const t = useTranslations("calendar");
  const format = useFormatter();
  const locale = useLocale();
  const dateLocale = locale === "en" ? enUS : zhTW;
  const weekStartsOn = dateLocale.options?.weekStartsOn ?? 0;
  const { canEdit } = useProjectContext();
  const { visibleTasks } = useVisibleTasks();
  const { update } = useTaskActions();
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [dragging, setDragging] = useState<Task | null>(null);

  const days = useMemo(
    () =>
      eachDayOfInterval({
        start: startOfWeek(startOfMonth(month), { weekStartsOn }),
        end: endOfWeek(endOfMonth(month), { weekStartsOn }),
      }),
    [month, weekStartsOn],
  );

  // 截止日 → 任務
  const byDate = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const task of visibleTasks) {
      if (!task.due_date) continue;
      const list = map.get(task.due_date) ?? [];
      list.push(task);
      map.set(task.due_date, list);
    }
    return map;
  }, [visibleTasks]);

  const undated = visibleTasks.filter((task) => !task.due_date).length;
  const weekdays = days.slice(0, 7);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
  );

  function handleDragEnd({ active, over }: DragEndEvent): void {
    setDragging(null);
    const task = visibleTasks.find((item) => item.id === active.id);
    if (!task || !over) return;
    const date = String(over.id);
    if (date === task.due_date) return;
    // 開始日不可晚於截止日：往前拖超過開始日時，一併把開始日移到同一天
    const startDate = task.start_date && task.start_date > date ? date : task.start_date;
    update(task, { due_date: date, start_date: startDate });
  }

  const monthLabel = format.dateTime(month, { year: "numeric", month: "long" });

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="min-w-[8rem] text-base font-semibold">{monthLabel}</h2>
        <div className="flex items-center">
          <Button variant="ghost" size="icon" onClick={() => setMonth((current) => addMonths(current, -1))} aria-label={t("previous")}>
            <ChevronLeft />
          </Button>
          <Button variant="ghost" size="icon" onClick={() => setMonth((current) => addMonths(current, 1))} aria-label={t("next")}>
            <ChevronRight />
          </Button>
        </div>
        <Button variant="outline" size="sm" onClick={() => setMonth(startOfMonth(new Date()))}>
          {t("today")}
        </Button>
        {undated > 0 && <span className="ml-auto text-xs text-muted-foreground">{t("undated", { count: undated })}</span>}
      </div>

      {/* ---------- 桌機：月曆格 ---------- */}
      <DndContext
        sensors={sensors}
        onDragStart={({ active }) => setDragging(visibleTasks.find((task) => task.id === active.id) ?? null)}
        onDragEnd={handleDragEnd}
        onDragCancel={() => setDragging(null)}
      >
        <div className="hidden overflow-hidden rounded-lg border md:block">
          <div className="grid grid-cols-7 border-b bg-muted/40">
            {weekdays.map((day) => (
              <div key={day.toISOString()} className="px-2 py-1.5 text-xs font-medium text-muted-foreground">
                {format.dateTime(day, { weekday: "short" })}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {days.map((day) => {
              const key = toDateOnly(day);
              return (
                <DayCell
                  key={key}
                  date={day}
                  dateKey={key}
                  tasks={byDate.get(key) ?? []}
                  inMonth={isSameMonth(day, month)}
                  canEdit={canEdit}
                  onCreate={() => onCreate({ dueDate: key })}
                />
              );
            })}
          </div>
        </div>
        <DragOverlay>{dragging && <TaskChip task={dragging} overlay />}</DragOverlay>
      </DndContext>

      {/* ---------- 手機：議程清單 ---------- */}
      <Agenda month={month} byDate={byDate} />
    </div>
  );
}

interface DayCellProps {
  date: Date;
  dateKey: string;
  tasks: Task[];
  inMonth: boolean;
  canEdit: boolean;
  onCreate: () => void;
}

function DayCell({ date, dateKey, tasks, inMonth, canEdit, onCreate }: DayCellProps) {
  const t = useTranslations("calendar");
  const format = useFormatter();
  const { setNodeRef, isOver } = useDroppable({ id: dateKey, disabled: !canEdit });
  const visible = tasks.slice(0, MAX_PER_CELL);
  const hidden = tasks.length - visible.length;

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "group relative min-h-[7.5rem] border-b border-r p-1.5 transition-colors [&:nth-child(7n)]:border-r-0",
        !inMonth && "bg-muted/30 text-muted-foreground",
        isOver && "bg-primary/10",
      )}
    >
      <div className="mb-1 flex items-center justify-between">
        <span
          className={cn(
            "flex h-6 w-6 items-center justify-center rounded-full text-xs",
            isToday(date) && "bg-primary font-semibold text-primary-foreground",
          )}
        >
          {format.dateTime(date, { day: "numeric" })}
        </span>
        {canEdit && (
          <button
            type="button"
            onClick={onCreate}
            className="rounded p-0.5 text-muted-foreground opacity-0 transition-opacity hover:bg-accent hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100"
            aria-label={t("addOn", { date: format.dateTime(date, { month: "long", day: "numeric" }) })}
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      <div className="grid gap-1">
        {visible.map((task) => (
          <DraggableChip key={task.id} task={task} disabled={!canEdit} />
        ))}
        {hidden > 0 && (
          <Popover>
            <PopoverTrigger asChild>
              <button type="button" className="rounded px-1 text-left text-xs text-muted-foreground hover:bg-accent hover:text-foreground">
                {t("more", { count: hidden })}
              </button>
            </PopoverTrigger>
            <PopoverContent className="grid w-60 gap-1 p-2">
              <p className="mb-1 text-xs font-medium">{format.dateTime(date, { month: "long", day: "numeric", weekday: "short" })}</p>
              {tasks.map((task) => (
                <TaskChip key={task.id} task={task} />
              ))}
            </PopoverContent>
          </Popover>
        )}
      </div>
    </div>
  );
}

function DraggableChip({ task, disabled }: { task: Task; disabled: boolean }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: task.id, disabled });
  return (
    <div ref={setNodeRef} {...attributes} {...listeners} className={cn(isDragging && "opacity-40")}>
      <TaskChip task={task} />
    </div>
  );
}

/** 行事曆上的任務小條；左側色條為欄位顏色 */
function TaskChip({ task, overlay }: { task: Task; overlay?: boolean }) {
  const { statusById, openTask } = useProjectContext();
  const status = statusById.get(task.status_id);
  return (
    <button
      type="button"
      onClick={() => openTask(task.id)}
      className={cn(
        "flex w-full items-center gap-1 truncate rounded border-l-2 bg-card px-1.5 py-0.5 text-left text-xs shadow-sm transition-colors hover:bg-accent",
        task.completed_at && "text-muted-foreground line-through",
        isOverdue(task) && "text-destructive",
        overlay && "w-44 shadow-lg ring-1 ring-primary/30",
      )}
      style={{ borderLeftColor: status?.color }}
    >
      <PriorityIcon priority={task.priority} className="h-3 w-3 shrink-0" />
      <span className="truncate">{task.title}</span>
    </button>
  );
}

/** 手機版：本月有任務的日期清單 */
function Agenda({ month, byDate }: { month: Date; byDate: Map<string, Task[]> }) {
  const t = useTranslations("calendar");
  const format = useFormatter();
  const start = startOfMonth(month);
  const dates = eachDayOfInterval({ start, end: endOfMonth(month) })
    .map((day) => toDateOnly(day))
    .filter((key) => byDate.has(key));

  return (
    <div className="md:hidden">
      {dates.length === 0 ? (
        <p className="rounded-lg border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">
          {t("emptyMonth")}
        </p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {dates.map((key) => {
            const day = parseDateOnly(key);
            return (
              <li key={key} className="flex gap-3 px-3 py-2.5">
                <div className={cn("w-12 shrink-0 text-center", isToday(day) && "text-primary")}>
                  <p className="text-[11px] text-muted-foreground">{format.dateTime(day, { weekday: "short" })}</p>
                  <p className="text-lg font-semibold leading-tight">{format.dateTime(day, { day: "numeric" })}</p>
                </div>
                <div className="grid min-w-0 flex-1 gap-1">
                  {(byDate.get(key) ?? []).map((task) => (
                    <TaskChip key={task.id} task={task} />
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
