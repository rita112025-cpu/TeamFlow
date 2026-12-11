// =============================================================================
// 任務欄位選擇器（狀態、優先級、指派人、日期、標籤）
// -----------------------------------------------------------------------------
// 每個選擇器都把 children 當作觸發按鈕（asChild），
// 因此同一個選擇器可用在看板卡片、列表列、詳情面板等不同外觀的位置。
// disabled 時直接渲染 children，不會開啟選單（Viewer / 已封存專案）。
// =============================================================================
"use client";

import { useState } from "react";
import { Check, Plus, Search, UserX, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { UserAvatar } from "@/components/shared/user-avatar";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import { useCreateLabel } from "@/hooks/queries/use-tasks";
import { toErrorKey } from "@/lib/app-error";
import { PRIORITIES, parseDateOnly, toDateOnly, type Priority } from "@/lib/tasks";
import { PROJECT_COLORS } from "@/lib/validations/project";

import { useProjectContext } from "./project-context";
import { PriorityIcon, StatusIcon, useStatusName } from "./task-atoms";

interface PickerBase {
  children: React.ReactElement;
  disabled?: boolean;
}

// -----------------------------------------------------------------------------
// 狀態（看板欄位）
// -----------------------------------------------------------------------------
export function StatusPicker({ value, onChange, children, disabled }: PickerBase & {
  value: string;
  onChange: (statusId: string) => void;
}) {
  const t = useTranslations("tasks");
  const { statuses } = useProjectContext();
  const statusName = useStatusName();
  if (disabled) return children;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild aria-label={t("fields.status")}>
        {children}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-52" onClick={(event) => event.stopPropagation()}>
        {statuses.map((status) => (
          <DropdownMenuItem key={status.id} onSelect={() => status.id !== value && onChange(status.id)}>
            <StatusIcon status={status} />
            <span className="flex-1 truncate">{statusName(status)}</span>
            {status.id === value && <Check className="text-primary" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// -----------------------------------------------------------------------------
// 優先級
// -----------------------------------------------------------------------------
export function PriorityPicker({ value, onChange, children, disabled }: PickerBase & {
  value: Priority;
  onChange: (priority: Priority) => void;
}) {
  const t = useTranslations("tasks");
  if (disabled) return children;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild aria-label={t("fields.priority")}>
        {children}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-44" onClick={(event) => event.stopPropagation()}>
        {PRIORITIES.map((priority) => (
          <DropdownMenuItem key={priority} onSelect={() => priority !== value && onChange(priority)}>
            <PriorityIcon priority={priority} />
            <span className="flex-1">{t(`priority.${priority}`)}</span>
            {priority === value && <Check className="text-primary" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// -----------------------------------------------------------------------------
// 指派人（可搜尋；Viewer 不能被指派，DB trigger 也會檢查是否為成員）
// -----------------------------------------------------------------------------
export function AssigneePicker({ value, onChange, children, disabled }: PickerBase & {
  value: string | null;
  onChange: (userId: string | null) => void;
}) {
  const t = useTranslations("tasks");
  const { members } = useProjectContext();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  if (disabled) return children;

  const keyword = query.trim().toLowerCase();
  const candidates = members.filter(
    (member) =>
      member.role !== "viewer" &&
      (!keyword ||
        [member.profile?.full_name, member.profile?.email].some((item) => item?.toLowerCase().includes(keyword))),
  );

  function select(userId: string | null): void {
    if (userId !== value) onChange(userId);
    setOpen(false);
    setQuery("");
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild aria-label={t("fields.assignee")}>
        {children}
      </PopoverTrigger>
      <PopoverContent className="w-64 p-1" onClick={(event) => event.stopPropagation()}>
        <div className="relative p-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("searchMembers")}
            className="h-8 pl-7"
            autoFocus
          />
        </div>
        <ul className="max-h-64 overflow-y-auto py-1" role="listbox">
          <PickerOption selected={value === null} onSelect={() => select(null)}>
            <UserX className="h-4 w-4 text-muted-foreground" />
            {t("unassigned")}
          </PickerOption>
          {candidates.map((member) => (
            <PickerOption
              key={member.user_id}
              selected={member.user_id === value}
              onSelect={() => select(member.user_id)}
            >
              <UserAvatar
                name={member.profile?.full_name ?? member.profile?.email}
                avatarUrl={member.profile?.avatar_url}
                className="h-5 w-5 text-[10px]"
              />
              <span className="truncate">{member.profile?.full_name ?? member.profile?.email}</span>
            </PickerOption>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

function PickerOption({ selected, onSelect, children }: {
  selected: boolean;
  onSelect: () => void;
  children: React.ReactNode;
}) {
  return (
    <li role="option" aria-selected={selected}>
      <button
        type="button"
        onClick={onSelect}
        className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
      >
        {children}
        {selected && <Check className="ml-auto h-4 w-4 shrink-0 text-primary" />}
      </button>
    </li>
  );
}

// -----------------------------------------------------------------------------
// 日期
// -----------------------------------------------------------------------------
export function DatePicker({ value, onChange, children, disabled, fromDate, toDate }: PickerBase & {
  value: string | null;
  onChange: (date: string | null) => void;
  /** 可選範圍（開始日不可晚於截止日） */
  fromDate?: string | null;
  toDate?: string | null;
}) {
  const t = useTranslations("tasks");
  const [open, setOpen] = useState(false);
  if (disabled) return children;

  const selected = value ? parseDateOnly(value) : undefined;
  const matchers = [
    ...(fromDate ? [{ before: parseDateOnly(fromDate) }] : []),
    ...(toDate ? [{ after: parseDateOnly(toDate) }] : []),
  ];

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent className="relative w-auto p-2" onClick={(event) => event.stopPropagation()}>
        <Calendar
          mode="single"
          selected={selected}
          defaultMonth={selected}
          disabled={matchers}
          onSelect={(date) => {
            if (date) onChange(toDateOnly(date));
            setOpen(false);
          }}
        />
        <div className="mt-1 flex justify-between gap-2 border-t pt-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              onChange(toDateOnly(new Date()));
              setOpen(false);
            }}
          >
            {t("today")}
          </Button>
          {value && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                onChange(null);
                setOpen(false);
              }}
            >
              <X />
              {t("clearDate")}
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

// -----------------------------------------------------------------------------
// 標籤（多選；Admin 以上可直接新增標籤）
// -----------------------------------------------------------------------------
export function LabelPicker({ value, onToggle, children, disabled }: PickerBase & {
  value: string[];
  onToggle: (labelId: string, add: boolean) => void;
}) {
  const t = useTranslations();
  const { workspace, can } = useWorkspace();
  const { labels } = useProjectContext();
  const createLabel = useCreateLabel(workspace.id);
  const [query, setQuery] = useState("");
  if (disabled) return children;

  const keyword = query.trim();
  const filtered = labels.filter((label) => label.name.toLowerCase().includes(keyword.toLowerCase()));
  const exactMatch = labels.some((label) => label.name.toLowerCase() === keyword.toLowerCase());
  const canCreate = can("manageProjects") && keyword.length > 0 && keyword.length <= 40 && !exactMatch;

  function handleCreate(): void {
    const color = PROJECT_COLORS[labels.length % PROJECT_COLORS.length] as string;
    createLabel.mutate(
      { name: keyword, color },
      {
        onSuccess: (label) => {
          onToggle(label.id, true);
          setQuery("");
        },
        onError: (error) => toast.error(t(toErrorKey(error))),
      },
    );
  }

  return (
    <Popover onOpenChange={(open) => !open && setQuery("")}>
      <PopoverTrigger asChild aria-label={t("tasks.fields.labels")}>
        {children}
      </PopoverTrigger>
      <PopoverContent className="w-64 p-1" onClick={(event) => event.stopPropagation()}>
        <div className="p-1">
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && canCreate) {
                event.preventDefault();
                handleCreate();
              }
            }}
            placeholder={can("manageProjects") ? t("tasks.searchOrCreateLabel") : t("tasks.searchLabels")}
            className="h-8"
            autoFocus
          />
        </div>
        <ul className="max-h-64 overflow-y-auto py-1">
          {filtered.map((label) => {
            const selected = value.includes(label.id);
            return (
              <PickerOption key={label.id} selected={selected} onSelect={() => onToggle(label.id, !selected)}>
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: label.color }} />
                <span className="truncate">{label.name}</span>
              </PickerOption>
            );
          })}
          {filtered.length === 0 && !canCreate && (
            <li className="px-2 py-3 text-center text-xs text-muted-foreground">{t("tasks.noLabels")}</li>
          )}
        </ul>
        {canCreate && (
          <button
            type="button"
            onClick={handleCreate}
            disabled={createLabel.isPending}
            className="flex w-full items-center gap-2 rounded-sm border-t px-2 py-2 text-left text-sm transition-colors hover:bg-accent disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            <span className="truncate">{t("tasks.createLabel", { name: keyword })}</span>
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
}
