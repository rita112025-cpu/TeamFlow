// =============================================================================
// TaskToolbar：專案頁的工具列
// - 視圖切換（Board / List / Calendar / Timeline），存在網址 ?view=
// - 搜尋（標題、說明、任務編號）
// - 篩選（指派人、優先級、標籤、截止日、是否顯示已完成）
// - 排序（看板固定依手動順序，所以 Board 視圖不顯示排序）
// =============================================================================
"use client";

import {
  ArrowDownNarrowWide,
  ArrowUpNarrowWide,
  CalendarDays,
  Columns3,
  GanttChart,
  ListFilter,
  List as ListIcon,
  Search,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { UserAvatar } from "@/components/shared/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PRIORITIES } from "@/lib/tasks";
import { cn } from "@/lib/utils";
import {
  UNASSIGNED,
  hasActiveFilters,
  useTaskFilters,
  type DueFilter,
  type TaskSortKey,
} from "@/stores/task-filter-store";

import { useProjectContext } from "./project-context";
import { PriorityIcon } from "./task-atoms";

export const TASK_VIEWS = ["board", "list", "calendar", "timeline"] as const;
export type TaskView = (typeof TASK_VIEWS)[number];

const VIEW_ICONS = { board: Columns3, list: ListIcon, calendar: CalendarDays, timeline: GanttChart };
const SORT_KEYS: TaskSortKey[] = ["manual", "priority", "due_date", "created_at", "updated_at", "title"];
const DUE_FILTERS: DueFilter[] = ["any", "overdue", "this_week", "no_date"];

interface TaskToolbarProps {
  view: TaskView;
  onViewChange: (view: TaskView) => void;
}

export function TaskToolbar({ view, onViewChange }: TaskToolbarProps) {
  const t = useTranslations("tasks");
  const { project } = useProjectContext();
  const { filters, setFilters, resetFilters } = useTaskFilters(project.id);
  const active = hasActiveFilters(filters);

  return (
    <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
      <Tabs value={view} onValueChange={(value) => onViewChange(value as TaskView)}>
        <TabsList className="w-full justify-start overflow-x-auto lg:w-auto">
          {TASK_VIEWS.map((item) => {
            const Icon = VIEW_ICONS[item];
            return (
              <TabsTrigger key={item} value={item}>
                <Icon />
                {t(`views.${item}`)}
              </TabsTrigger>
            );
          })}
        </TabsList>
      </Tabs>

      <div className="flex flex-1 items-center gap-2">
        <div className="relative min-w-0 flex-1 lg:max-w-xs lg:ml-auto">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={filters.search}
            onChange={(event) => setFilters({ search: event.target.value })}
            placeholder={t("searchPlaceholder")}
            aria-label={t("searchPlaceholder")}
            className="h-9 pl-8 pr-8"
          />
          {filters.search && (
            <button
              type="button"
              onClick={() => setFilters({ search: "" })}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
              aria-label={t("clearSearch")}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <FilterPopover />
        {view !== "board" && <SortMenu />}

        {active && (
          <Button variant="ghost" size="sm" onClick={resetFilters} className="shrink-0">
            {t("clearFilters")}
          </Button>
        )}
      </div>
    </div>
  );
}

function FilterPopover() {
  const t = useTranslations("tasks");
  const { project, members, labels } = useProjectContext();
  const { filters, setFilters } = useTaskFilters(project.id);
  const count =
    filters.assigneeIds.length +
    filters.priorities.length +
    filters.labelIds.length +
    (filters.due !== "any" ? 1 : 0) +
    (filters.showCompleted ? 0 : 1);

  /** 陣列中有就移除、沒有就加入 */
  function toggle<T>(list: T[], item: T): T[] {
    return list.includes(item) ? list.filter((value) => value !== item) : [...list, item];
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" className="h-9 shrink-0 gap-1.5 px-3">
          <ListFilter className="h-4 w-4" />
          <span className="hidden sm:inline">{t("filter")}</span>
          {count > 0 && <Badge className="h-5 min-w-5 justify-center px-1.5">{count}</Badge>}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="max-h-[70vh] w-72 overflow-y-auto p-0">
        <FilterSection title={t("fields.assignee")}>
          <FilterCheck
            checked={filters.assigneeIds.includes(UNASSIGNED)}
            onChange={() => setFilters({ assigneeIds: toggle(filters.assigneeIds, UNASSIGNED) })}
          >
            {t("unassigned")}
          </FilterCheck>
          {members.map((member) => (
            <FilterCheck
              key={member.user_id}
              checked={filters.assigneeIds.includes(member.user_id)}
              onChange={() => setFilters({ assigneeIds: toggle(filters.assigneeIds, member.user_id) })}
            >
              <UserAvatar
                name={member.profile?.full_name ?? member.profile?.email}
                avatarUrl={member.profile?.avatar_url}
                className="h-4 w-4 text-[8px]"
              />
              <span className="truncate">{member.profile?.full_name ?? member.profile?.email}</span>
            </FilterCheck>
          ))}
        </FilterSection>
        <Separator />
        <FilterSection title={t("fields.priority")}>
          {PRIORITIES.map((priority) => (
            <FilterCheck
              key={priority}
              checked={filters.priorities.includes(priority)}
              onChange={() => setFilters({ priorities: toggle(filters.priorities, priority) })}
            >
              <PriorityIcon priority={priority} />
              {t(`priority.${priority}`)}
            </FilterCheck>
          ))}
        </FilterSection>
        {labels.length > 0 && (
          <>
            <Separator />
            <FilterSection title={t("fields.labels")}>
              {labels.map((label) => (
                <FilterCheck
                  key={label.id}
                  checked={filters.labelIds.includes(label.id)}
                  onChange={() => setFilters({ labelIds: toggle(filters.labelIds, label.id) })}
                >
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: label.color }} />
                  <span className="truncate">{label.name}</span>
                </FilterCheck>
              ))}
            </FilterSection>
          </>
        )}
        <Separator />
        <FilterSection title={t("fields.dueDate")}>
          <div className="grid grid-cols-2 gap-1">
            {DUE_FILTERS.map((due) => (
              <button
                key={due}
                type="button"
                onClick={() => setFilters({ due })}
                aria-pressed={filters.due === due}
                className={cn(
                  "rounded-md border px-2 py-1 text-xs transition-colors hover:bg-accent",
                  filters.due === due && "border-primary bg-primary/10 text-primary hover:bg-primary/15",
                )}
              >
                {t(`dueFilter.${due}`)}
              </button>
            ))}
          </div>
        </FilterSection>
        <Separator />
        <label className="flex cursor-pointer items-center justify-between px-3 py-3 text-sm">
          {t("showCompleted")}
          <Switch
            checked={filters.showCompleted}
            onCheckedChange={(checked) => setFilters({ showCompleted: checked })}
          />
        </label>
      </PopoverContent>
    </Popover>
  );
}

function FilterSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="px-3 py-2.5">
      <p className="mb-1.5 text-xs font-medium text-muted-foreground">{title}</p>
      <div className="grid gap-0.5">{children}</div>
    </div>
  );
}

function FilterCheck({ checked, onChange, children }: {
  checked: boolean;
  onChange: () => void;
  children: React.ReactNode;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2 rounded-sm px-1 py-1 text-sm hover:bg-accent">
      <Checkbox checked={checked} onCheckedChange={onChange} />
      {children}
    </label>
  );
}

function SortMenu() {
  const t = useTranslations("tasks");
  const { project } = useProjectContext();
  const { filters, setFilters } = useTaskFilters(project.id);
  const DirectionIcon = filters.sortDesc ? ArrowDownNarrowWide : ArrowUpNarrowWide;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="h-9 shrink-0 gap-1.5 px-3" aria-label={t("sortBy")}>
          <DirectionIcon className="h-4 w-4" />
          <span className="hidden sm:inline">{t(`sort.${filters.sort}`)}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuLabel>{t("sortBy")}</DropdownMenuLabel>
        {SORT_KEYS.map((key) => (
          <DropdownMenuItem key={key} onSelect={() => setFilters({ sort: key })}>
            <span className="flex-1">{t(`sort.${key}`)}</span>
            {filters.sort === key && <span className="h-1.5 w-1.5 rounded-full bg-primary" />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => setFilters({ sortDesc: !filters.sortDesc })}>
          <DirectionIcon />
          {filters.sortDesc ? t("descending") : t("ascending")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
