// =============================================================================
// DocEditor：Markdown 編輯器，支援 Notion 風格的 / 指令
// -----------------------------------------------------------------------------
// - 在行首或空白後輸入「/」跳出指令選單，繼續輸入可篩選
//   ↑ ↓ 選擇、Enter / Tab 套用、Esc 關閉（輸入法組字中的 Enter 不會誤觸）
// - 「連結任務」會切換成任務搜尋，選擇後插入 [WEB-12 標題](任務網址)，
//   文件儲存時會把這些連結同步成 doc_task_links（任務詳情可看到反向連結）
// - 內容就是純 Markdown，預覽使用共用的 <Markdown> 元件
// =============================================================================
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckSquare,
  Code2,
  Heading1,
  Heading2,
  Heading3,
  Link2,
  List,
  ListOrdered,
  Minus,
  Quote,
  Table2,
  CalendarDays,
  type LucideIcon,
} from "lucide-react";
import { format } from "date-fns";
import { useTranslations } from "next-intl";

import { useWorkspace } from "@/components/workspace/workspace-provider";
import { useProjects } from "@/hooks/queries/use-projects";
import { useTaskSearch } from "@/hooks/queries/use-docs";
import { taskLinkMarkdown } from "@/lib/docs";
import { getCaretCoordinates } from "@/lib/caret";
import { taskKey } from "@/lib/tasks";
import { cn } from "@/lib/utils";

const MAX_LENGTH = 200_000;

type CommandId =
  | "h1"
  | "h2"
  | "h3"
  | "bullet"
  | "numbered"
  | "todo"
  | "quote"
  | "code"
  | "table"
  | "divider"
  | "date"
  | "task";

interface SlashCommand {
  id: CommandId;
  icon: LucideIcon;
  /** 要插入的文字（函式用於每次動態產生，例如今天日期） */
  text: string | (() => string);
  /** 插入後游標落在插入文字的第幾個字元（預設在最後） */
  caret?: number;
  /** 區塊指令：必須從行首開始，不在行首時先換行 */
  block: boolean;
}

const COMMANDS: SlashCommand[] = [
  { id: "h1", icon: Heading1, text: "# ", block: true },
  { id: "h2", icon: Heading2, text: "## ", block: true },
  { id: "h3", icon: Heading3, text: "### ", block: true },
  { id: "bullet", icon: List, text: "- ", block: true },
  { id: "numbered", icon: ListOrdered, text: "1. ", block: true },
  { id: "todo", icon: CheckSquare, text: "- [ ] ", block: true },
  { id: "quote", icon: Quote, text: "> ", block: true },
  { id: "code", icon: Code2, text: "```\n\n```\n", caret: 4, block: true },
  { id: "table", icon: Table2, text: "| A | B |\n| --- | --- |\n|  |  |\n", caret: 28, block: true },
  { id: "divider", icon: Minus, text: "---\n", block: true },
  { id: "date", icon: CalendarDays, text: () => format(new Date(), "yyyy-MM-dd"), block: false },
  { id: "task", icon: Link2, text: "", block: false },
];

interface SlashState {
  /** 「/」所在的字元位置 */
  start: number;
  /** 「/」後面已輸入的篩選文字 */
  query: string;
  top: number;
  left: number;
  mode: "commands" | "task";
}

interface DocEditorProps {
  value: string;
  onChange: (value: string) => void;
}

export function DocEditor({ value, onChange }: DocEditorProps) {
  const t = useTranslations("docs");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [slash, setSlash] = useState<SlashState | null>(null);
  const [highlight, setHighlight] = useState(0);

  const filtered = useMemo(() => {
    if (!slash || slash.mode !== "commands") return [];
    const keyword = slash.query.toLowerCase();
    return COMMANDS.filter(
      (command) =>
        command.id.includes(keyword) || t(`commands.${command.id}.label`).toLowerCase().includes(keyword),
    );
  }, [slash, t]);

  // 篩選後沒有任何指令就關閉選單（讓使用者可以正常輸入一般的斜線文字）
  useEffect(() => {
    if (slash?.mode === "commands" && filtered.length === 0) setSlash(null);
  }, [slash, filtered.length]);

  function placeCaret(position: number): void {
    requestAnimationFrame(() => {
      const textarea = textareaRef.current;
      if (!textarea) return;
      textarea.focus();
      textarea.setSelectionRange(position, position);
    });
  }

  /** 在輸入位置偵測「/」：必須在行首或空白後，且到游標之間沒有空白 */
  function detectSlash(text: string, caret: number): void {
    const textarea = textareaRef.current;
    const before = text.slice(0, caret);
    const match = /(?:^|\s)\/([^\s/]*)$/.exec(before);
    if (!match || !textarea) {
      setSlash((current) => (current?.mode === "task" ? current : null));
      return;
    }
    const query = match[1] ?? "";
    const start = caret - query.length - 1;
    const coordinates = getCaretCoordinates(textarea, start);
    setSlash({ start, query, top: coordinates.top + coordinates.height, left: coordinates.left, mode: "commands" });
    setHighlight(0);
  }

  function applyCommand(command: SlashCommand): void {
    if (!slash) return;
    const end = slash.start + 1 + slash.query.length;

    if (command.id === "task") {
      // 先把「/task」從文字中移除，記下插入位置，改用搜尋框選任務
      onChange(value.slice(0, slash.start) + value.slice(end));
      setSlash({ ...slash, query: "", mode: "task" });
      return;
    }

    const raw = typeof command.text === "function" ? command.text() : command.text;
    const lineStart = value.lastIndexOf("\n", slash.start - 1) + 1;
    const needsNewline = command.block && value.slice(lineStart, slash.start).trim() !== "";
    const text = (needsNewline ? "\n" : "") + raw;
    const caretInText = (needsNewline ? 1 : 0) + (command.caret ?? raw.length);

    const next = value.slice(0, slash.start) + text + value.slice(end);
    if (next.length > MAX_LENGTH) return;
    onChange(next);
    setSlash(null);
    placeCaret(slash.start + caretInText);
  }

  function insertTaskLink(markdown: string): void {
    if (!slash) return;
    const next = value.slice(0, slash.start) + markdown + " " + value.slice(slash.start);
    if (next.length > MAX_LENGTH) return;
    onChange(next);
    setSlash(null);
    placeCaret(slash.start + markdown.length + 1);
  }

  function closeTaskMode(): void {
    if (!slash) return;
    setSlash(null);
    placeCaret(slash.start);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>): void {
    if (!slash || slash.mode !== "commands" || event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlight((current) => (current + 1) % filtered.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlight((current) => (current - 1 + filtered.length) % filtered.length);
    } else if (event.key === "Enter" || event.key === "Tab") {
      event.preventDefault();
      const command = filtered[highlight];
      if (command) applyCommand(command);
    } else if (event.key === "Escape") {
      event.preventDefault();
      setSlash(null);
    }
  }

  return (
    <div className="relative">
      <textarea
        ref={textareaRef}
        value={value}
        maxLength={MAX_LENGTH}
        onChange={(event) => {
          onChange(event.target.value);
          detectSlash(event.target.value, event.target.selectionStart);
        }}
        onKeyDown={handleKeyDown}
        // 點擊或用方向鍵移動游標後重新判斷是否還在輸入 / 指令
        onClick={(event) => detectSlash(event.currentTarget.value, event.currentTarget.selectionStart)}
        onBlur={() => setSlash((current) => (current?.mode === "task" ? current : null))}
        placeholder={t("editorPlaceholder")}
        aria-label={t("editorLabel")}
        className="min-h-[50vh] w-full resize-none rounded-md border border-transparent bg-transparent px-1 py-2 font-mono text-[14px] leading-6 outline-none [field-sizing:content] hover:border-input focus-visible:border-input focus-visible:ring-1 focus-visible:ring-ring"
      />

      {slash?.mode === "commands" && filtered.length > 0 && (
        <ul
          role="listbox"
          aria-label={t("commandsLabel")}
          style={{ top: slash.top + 4, left: Math.min(slash.left, 240) }}
          className="absolute z-50 max-h-72 w-72 overflow-y-auto rounded-md border bg-popover p-1 shadow-lg"
        >
          {filtered.map((command, index) => (
            <li key={command.id} role="option" aria-selected={index === highlight}>
              <button
                type="button"
                // 避免按下時 textarea 失焦
                onMouseDown={(event) => {
                  event.preventDefault();
                  applyCommand(command);
                }}
                onMouseEnter={() => setHighlight(index)}
                className={cn(
                  "flex w-full items-center gap-3 rounded-sm px-2 py-1.5 text-left",
                  index === highlight ? "bg-accent" : "hover:bg-accent",
                )}
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded border bg-background">
                  <command.icon className="h-4 w-4" aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{t(`commands.${command.id}.label`)}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {t(`commands.${command.id}.description`)}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {slash?.mode === "task" && (
        <TaskSearchMenu
          top={slash.top + 4}
          left={Math.min(slash.left, 160)}
          onPick={insertTaskLink}
          onClose={closeTaskMode}
        />
      )}
    </div>
  );
}

/** 「連結任務」的搜尋選單 */
function TaskSearchMenu({
  top,
  left,
  onPick,
  onClose,
}: {
  top: number;
  left: number;
  onPick: (markdown: string) => void;
  onClose: () => void;
}) {
  const t = useTranslations("docs");
  const { workspace } = useWorkspace();
  const { data: projects } = useProjects(workspace.id);
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [highlight, setHighlight] = useState(0);
  const { data: results = [], isFetching, isError } = useTaskSearch(workspace.id, debounced);

  const keyByProject = useMemo(
    () => new Map((projects ?? []).map((project) => [project.id, project.key])),
    [projects],
  );

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query), 250);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => setHighlight(0), [results]);

  function pick(index: number): void {
    const task = results[index];
    if (!task) return;
    const key = taskKey(keyByProject.get(task.project_id) ?? "", task.number);
    onPick(
      taskLinkMarkdown({
        slug: workspace.slug,
        projectId: task.project_id,
        taskId: task.id,
        label: `${key} ${task.title}`,
      }),
    );
  }

  return (
    <div
      style={{ top, left }}
      className="absolute z-50 w-80 rounded-md border bg-popover p-2 shadow-lg"
      role="dialog"
      aria-label={t("linkTask")}
    >
      <input
        autoFocus
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Escape") {
            event.preventDefault();
            onClose();
          } else if (event.key === "ArrowDown" && results.length > 0) {
            event.preventDefault();
            setHighlight((current) => (current + 1) % results.length);
          } else if (event.key === "ArrowUp" && results.length > 0) {
            event.preventDefault();
            setHighlight((current) => (current - 1 + results.length) % results.length);
          } else if (event.key === "Enter") {
            event.preventDefault();
            pick(highlight);
          }
        }}
        placeholder={t("searchTasks")}
        aria-label={t("searchTasks")}
        className="h-8 w-full rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-1 focus-visible:ring-ring"
      />
      <ul role="listbox" className="mt-1 max-h-60 overflow-y-auto">
        {results.map((task, index) => (
          <li key={task.id} role="option" aria-selected={index === highlight}>
            <button
              type="button"
              onClick={() => pick(index)}
              onMouseEnter={() => setHighlight(index)}
              className={cn(
                "flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm",
                index === highlight ? "bg-accent" : "hover:bg-accent",
              )}
            >
              <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                {taskKey(keyByProject.get(task.project_id) ?? "", task.number)}
              </span>
              <span className="truncate">{task.title}</span>
            </button>
          </li>
        ))}
      </ul>
      {isError ? (
        <p className="px-2 py-2 text-xs text-destructive">{t("searchFailed")}</p>
      ) : debounced.trim() === "" ? (
        <p className="px-2 py-2 text-xs text-muted-foreground">{t("searchTasksHint")}</p>
      ) : !isFetching && results.length === 0 ? (
        <p className="px-2 py-2 text-xs text-muted-foreground">{t("noTasksFound")}</p>
      ) : null}
    </div>
  );
}
