// =============================================================================
// TimelineView：時間軸（甘特圖）視圖
// -----------------------------------------------------------------------------
// - 顯示 6 週範圍，每列一個有日期的任務：長條從開始日到截止日
//   （只有其中一個日期時顯示為單日）
// - Member 以上可拖拉：拖長條整段移動、拖左右兩端調整開始日 / 截止日
//   使用原生 Pointer Events（滑鼠 + 觸控），放開時才寫入資料庫
// - 沒有日期的任務列在下方「未排程」，點擊開啟詳情設定日期
// =============================================================================
"use client";

import { useMemo, useRef, useState } from "react";
import { addDays, differenceInCalendarDays, eachDayOfInterval, isToday, isWeekend, startOfWeek } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import type { Task } from "@/hooks/queries/use-tasks";
import { parseDateOnly, taskKey, toDateOnly } from "@/lib/tasks";
import { cn } from "@/lib/utils";

import type { CreateTaskDefaults } from "./create-task-dialog";
import { useProjectContext } from "./project-context";
import { PriorityIcon } from "./task-atoms";
import { useTaskActions } from "./use-task-actions";
import { useVisibleTasks } from "./use-visible-tasks";
import { ViewEmptyState } from "./view-empty-state";

const DAY_WIDTH = 36;
const RANGE_DAYS = 42;
const SHIFT_DAYS = 14;

type DragMode = "move" | "start" | "end";

interface DragState {
  taskId: string;
  mode: DragMode;
  originX: number;
  delta: number;
}

/** 任務的時間範圍（只有一個日期時視為單日） */
function taskRange(task: Task): { start: Date; end: Date } | null {
  const startValue = task.start_date ?? task.due_date;
  const endValue = task.due_date ?? task.start_date;
  if (!startValue || !endValue) return null;
  return { start: parseDateOnly(startValue), end: parseDateOnly(endValue) };
}

/** 套用拖拉位移後的新範圍（保證開始日不晚於截止日） */
function shiftedRange(range: { start: Date; end: Date }, mode: DragMode, delta: number) {
  if (mode === "move") return { start: addDays(range.start, delta), end: addDays(range.end, delta) };
  if (mode === "start") {
    const start = addDays(range.start, delta);
    return { start: start > range.end ? range.end : start, end: range.end };
  }
  const end = addDays(range.end, delta);
  return { start: range.start, end: end < range.start ? range.start : end };
}

export function TimelineView({ onCreate }: { onCreate: (defaults?: CreateTaskDefaults) => void }) {
  const t = useTranslations("timeline");
  const format = useFormatter();
  const { project, statusById, canEdit, openTask } = useProjectContext();
  const { visibleTasks, totalTopLevel } = useVisibleTasks();
  const { update } = useTaskActions();
  const [rangeStart, setRangeStart] = useState(() => addDays(startOfWeek(new Date(), { weekStartsOn: 1 }), -7));
  const [drag, setDrag] = useState<DragState | null>(null);
  // 拖拉後放開時會觸發 click，用來忽略那一次 click
  const suppressClick = useRef(false);

  const days = useMemo(
    () => eachDayOfInterval({ start: rangeStart, end: addDays(rangeStart, RANGE_DAYS - 1) }),
    [rangeStart],
  );
  const rangeEnd = days[days.length - 1] as Date;

  const { scheduled, outside, unscheduled } = useMemo(() => {
    const inRange: Task[] = [];
    let outsideCount = 0;
    const noDate: Task[] = [];
    for (const task of visibleTasks) {
      const range = taskRange(task);
      if (!range) noDate.push(task);
      else if (range.end < rangeStart || range.start > rangeEnd) outsideCount += 1;
      else inRange.push(task);
    }
    inRange.sort((a, b) => {
      const ra = taskRange(a) as { start: Date };
      const rb = taskRange(b) as { start: Date };
      return ra.start.getTime() - rb.start.getTime() || a.position - b.position;
    });
    return { scheduled: inRange, outside: outsideCount, unscheduled: noDate };
  }, [visibleTasks, rangeStart, rangeEnd]);

  if (visibleTasks.length === 0) {
    return <ViewEmptyState totalTopLevel={totalTopLevel} onCreate={() => onCreate()} />;
  }

  function beginDrag(event: React.PointerEvent, task: Task, mode: DragMode): void {
    if (!canEdit || event.button !== 0) return;
    event.stopPropagation();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    setDrag({ taskId: task.id, mode, originX: event.clientX, delta: 0 });
  }

  function moveDrag(event: React.PointerEvent): void {
    if (!drag) return;
    const delta = Math.round((event.clientX - drag.originX) / DAY_WIDTH);
    if (delta !== drag.delta) setDrag({ ...drag, delta });
  }

  function endDrag(task: Task): void {
    if (!drag) return;
    const { delta, mode } = drag;
    setDrag(null);
    if (delta === 0) return;
    suppressClick.current = true;
    const range = taskRange(task);
    if (!range) return;
    const next = shiftedRange(range, mode, delta);
    // 原本只有截止日的任務整段移動時，維持「只有截止日」
    const keepStartEmpty = !task.start_date && mode !== "start";
    update(task, {
      start_date: keepStartEmpty ? null : toDateOnly(next.start),
      due_date: toDateOnly(next.end),
    });
  }

  const todayOffset = differenceInCalendarDays(new Date(), rangeStart);
  const gridWidth = RANGE_DAYS * DAY_WIDTH;

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-base font-semibold">
          {format.dateTimeRange(rangeStart, rangeEnd, { year: "numeric", month: "short", day: "numeric" })}
        </h2>
        <div className="flex items-center">
          <Button variant="ghost" size="icon" onClick={() => setRangeStart((d) => addDays(d, -SHIFT_DAYS))} aria-label={t("previous")}>
            <ChevronLeft />
          </Button>
          <Button variant="ghost" size="icon" onClick={() => setRangeStart((d) => addDays(d, SHIFT_DAYS))} aria-label={t("next")}>
            <ChevronRight />
          </Button>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setRangeStart(addDays(startOfWeek(new Date(), { weekStartsOn: 1 }), -7))}
        >
          {t("today")}
        </Button>
        {outside > 0 && <span className="ml-auto text-xs text-muted-foreground">{t("outside", { count: outside })}</span>}
      </div>

      <div className="overflow-x-auto rounded-lg border scrollbar-thin">
        {/* --title-col：左側任務名稱欄寬（手機較窄），日期格與長條都以它為起點 */}
        <div className="relative [--title-col:9rem] sm:[--title-col:15rem]" style={{ width: `calc(var(--title-col) + ${gridWidth}px)` }}>

          {/* ---------- 日期表頭 ---------- */}
          <div className="sticky top-0 z-20 flex border-b bg-background">
            <div className="sticky left-0 z-10 shrink-0 border-r bg-background px-3 py-2 text-xs font-medium text-muted-foreground" style={{ width: "var(--title-col)" }}>
              {t("task")}
            </div>
            {days.map((day) => (
              <div
                key={day.toISOString()}
                className={cn(
                  "flex shrink-0 flex-col items-center justify-center border-r py-1 text-[10px] text-muted-foreground last:border-r-0",
                  isWeekend(day) && "bg-muted/50",
                  isToday(day) && "font-semibold text-primary",
                )}
                style={{ width: DAY_WIDTH }}
              >
                <span>{day.getDate() === 1 || day === days[0] ? format.dateTime(day, { month: "short" }) : " "}</span>
                <span className="text-xs">{day.getDate()}</span>
              </div>
            ))}
          </div>

          {/* ---------- 任務列 ---------- */}
          <div className="relative">
            {/* 週末底色與今天的紅線 */}
            <div className="pointer-events-none absolute inset-y-0 flex" style={{ left: "var(--title-col)" }} aria-hidden>
              {days.map((day) => (
                <div key={day.toISOString()} className={cn("shrink-0 border-r border-border/50", isWeekend(day) && "bg-muted/40")} style={{ width: DAY_WIDTH }} />
              ))}
            </div>
            {todayOffset >= 0 && todayOffset < RANGE_DAYS && (
              <div
                className="pointer-events-none absolute inset-y-0 z-10 w-px bg-destructive/70"
                style={{ left: `calc(var(--title-col) + ${todayOffset * DAY_WIDTH + DAY_WIDTH / 2}px)` }}
                aria-hidden
              />
            )}

            {scheduled.length === 0 ? (
              <p className="relative py-10 text-center text-sm text-muted-foreground">{t("emptyRange")}</p>
            ) : (
              scheduled.map((task) => {
                const range = taskRange(task) as { start: Date; end: Date };
                const active = drag?.taskId === task.id ? drag : null;
                const shown = active ? shiftedRange(range, active.mode, active.delta) : range;
                const startIndex = Math.max(0, differenceInCalendarDays(shown.start, rangeStart));
                const endIndex = Math.min(RANGE_DAYS - 1, differenceInCalendarDays(shown.end, rangeStart));
                const status = statusById.get(task.status_id);
                const color = status?.color ?? "#6366f1";

                return (
                  <div key={task.id} className="relative flex h-10 items-center border-b last:border-b-0">
                    <button
                      type="button"
                      onClick={() => openTask(task.id)}
                      className="sticky left-0 z-10 flex h-full shrink-0 items-center gap-1.5 truncate border-r bg-background px-3 text-left text-sm transition-colors hover:bg-accent"
                      style={{ width: "var(--title-col)" }}
                    >
                      <PriorityIcon priority={task.priority} className="shrink-0" />
                      <span className="hidden font-mono text-[11px] text-muted-foreground sm:inline">
                        {taskKey(project.key, task.number)}
                      </span>
                      <span className={cn("truncate", task.completed_at && "text-muted-foreground line-through")}>{task.title}</span>
                    </button>

                    {endIndex >= startIndex && (
                      <div
                        className={cn("absolute top-2 h-6", active && "z-20")}
                        style={{
                          left: `calc(var(--title-col) + ${startIndex * DAY_WIDTH + 3}px)`,
                          width: (endIndex - startIndex + 1) * DAY_WIDTH - 6,
                        }}
                      >
                        <button
                          type="button"
                          onPointerDown={(event) => beginDrag(event, task, "move")}
                          onPointerMove={moveDrag}
                          onPointerUp={() => endDrag(task)}
                          onPointerCancel={() => setDrag(null)}
                          onClick={() => {
                            if (suppressClick.current) {
                              suppressClick.current = false;
                              return;
                            }
                            openTask(task.id);
                          }}
                          className={cn(
                            "group/bar relative flex h-full w-full touch-none items-center truncate rounded-md px-2 text-left text-xs font-medium text-white shadow-sm transition-shadow hover:shadow-md",
                            canEdit && "cursor-grab active:cursor-grabbing",
                            task.completed_at && "opacity-60",
                          )}
                          style={{ backgroundColor: color }}
                          aria-label={t("barLabel", {
                            title: task.title,
                            start: format.dateTime(shown.start, { month: "short", day: "numeric" }),
                            end: format.dateTime(shown.end, { month: "short", day: "numeric" }),
                          })}
                        >
                          <span className="truncate">{task.title}</span>
                          {canEdit && (
                            <>
                              <span
                                onPointerDown={(event) => beginDrag(event, task, "start")}
                                className="absolute inset-y-0 left-0 w-2 cursor-ew-resize rounded-l-md opacity-0 transition-opacity group-hover/bar:bg-black/20 group-hover/bar:opacity-100"
                                aria-hidden
                              />
                              <span
                                onPointerDown={(event) => beginDrag(event, task, "end")}
                                className="absolute inset-y-0 right-0 w-2 cursor-ew-resize rounded-r-md opacity-0 transition-opacity group-hover/bar:bg-black/20 group-hover/bar:opacity-100"
                                aria-hidden
                              />
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* ---------- 未排程 ---------- */}
      {unscheduled.length > 0 && (
        <section aria-labelledby="unscheduled-heading">
          <h3 id="unscheduled-heading" className="mb-2 text-sm font-medium">
            {t("unscheduled", { count: unscheduled.length })}
          </h3>
          <div className="flex flex-wrap gap-2">
            {unscheduled.map((task) => (
              <button
                key={task.id}
                type="button"
                onClick={() => openTask(task.id)}
                className="inline-flex max-w-[16rem] items-center gap-1.5 truncate rounded-md border bg-card px-2 py-1 text-xs transition-colors hover:bg-accent"
              >
                <PriorityIcon priority={task.priority} className="h-3 w-3 shrink-0" />
                <span className="truncate">{task.title}</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
