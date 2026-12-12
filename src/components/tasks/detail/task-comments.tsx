// =============================================================================
// TaskComments：留言（Markdown）+ @提及
// -----------------------------------------------------------------------------
// @提及：輸入「@」後跳出成員建議，選擇後插入「@名稱 」並記下對應的 user id；
//        送出時只保留內文中仍存在的提及，存入 mentioned_user_ids，
//        DB trigger 會通知被提及的人（以及任務的指派人 / 建立者有新留言）。
// 編輯：只有作者本人；刪除：作者本人或 Admin 以上（與 RLS 一致）
// 快捷鍵：Ctrl / ⌘ + Enter 送出
// =============================================================================
"use client";

import { useMemo, useRef, useState } from "react";
import { MessageSquare, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { toast } from "sonner";

import { Markdown } from "@/components/shared/markdown";
import { UserAvatar } from "@/components/shared/user-avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import type { MemberWithProfile } from "@/hooks/queries/use-members";
import {
  useComments,
  useCreateComment,
  useDeleteComment,
  useUpdateComment,
  type Comment,
} from "@/hooks/queries/use-task-details";
import { toErrorKey } from "@/lib/app-error";

import { useProjectContext } from "../project-context";

const MAX_LENGTH = 20_000;

function memberName(member: MemberWithProfile): string {
  return member.profile?.full_name || member.profile?.email || "";
}

/** 內文是否提及此名稱：「@名稱」後面必須是空白、標點或結尾（避免 @Anna 誤判成 Ann） */
function hasMention(body: string, name: string): boolean {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|\\s)@${escaped}(?=$|[\\s\\p{P}])`, "u").test(body);
}

/** 找出內文中出現「@名稱」的成員（編輯留言時沒有建議選單，改用掃描內文） */
function findMentionedUserIds(body: string, members: MemberWithProfile[]): string[] {
  return members.filter((member) => memberName(member) && hasMention(body, memberName(member))).map((member) => member.user_id);
}

export function TaskComments({ taskId, canEdit }: { taskId: string; canEdit: boolean }) {
  const t = useTranslations();
  const { data: comments, isLoading } = useComments(taskId);

  return (
    <section aria-label={t("comments.title")} className="space-y-4">
      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      ) : !comments?.length ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <MessageSquare className="h-4 w-4" />
          {t("comments.empty")}
        </p>
      ) : (
        <ul className="space-y-4">
          {comments.map((comment) => (
            <CommentItem key={comment.id} comment={comment} taskId={taskId} />
          ))}
        </ul>
      )}
      {canEdit && <CommentComposer taskId={taskId} />}
    </section>
  );
}

function CommentItem({ comment, taskId }: { comment: Comment; taskId: string }) {
  const t = useTranslations();
  const format = useFormatter();
  const { user, can } = useWorkspace();
  const { members } = useProjectContext();
  const updateComment = useUpdateComment(taskId);
  const deleteComment = useDeleteComment(taskId);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(comment.body);

  const isAuthor = comment.author_id === user.id;
  const canDelete = (isAuthor && can("editContent")) || can("manageProjects");
  const authorName = comment.author?.full_name ?? comment.author?.email ?? t("comments.deletedUser");

  function save(): void {
    const body = draft.trim();
    if (!body || body === comment.body) {
      setEditing(false);
      return;
    }
    updateComment.mutate(
      {
        id: comment.id,
        body: body.slice(0, MAX_LENGTH),
        // 保留原本的提及，加上編輯後新出現的 @名稱（自己不算）
        mentionedUserIds: [
          ...new Set([
            ...comment.mentioned_user_ids,
            ...findMentionedUserIds(body, members).filter((id) => id !== user.id),
          ]),
        ],
      },
      {
        onSuccess: () => setEditing(false),
        onError: (error) => toast.error(t(toErrorKey(error))),
      },
    );
  }

  return (
    <li className="group flex gap-2.5">
      <UserAvatar name={authorName} avatarUrl={comment.author?.avatar_url} className="mt-0.5 h-7 w-7" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-sm font-medium">{authorName}</span>
          <time className="text-xs text-muted-foreground" dateTime={comment.created_at}>
            {format.relativeTime(new Date(comment.created_at))}
          </time>
          {comment.edited_at && <span className="text-xs text-muted-foreground">{t("comments.edited")}</span>}
          {(isAuthor || canDelete) && !editing && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="ml-auto h-6 w-6 opacity-0 focus-visible:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100"
                  aria-label={t("comments.actions")}
                >
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {isAuthor && can("editContent") && (
                  <DropdownMenuItem onSelect={() => setEditing(true)}>
                    <Pencil />
                    {t("comments.edit")}
                  </DropdownMenuItem>
                )}
                {canDelete && (
                  <DropdownMenuItem
                    destructive
                    onSelect={() =>
                      deleteComment.mutate(comment.id, {
                        onError: (error) => toast.error(t(toErrorKey(error))),
                      })
                    }
                  >
                    <Trash2 />
                    {t("comments.delete")}
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
        {editing ? (
          <div className="mt-1 space-y-2">
            <Textarea
              autoFocus
              value={draft}
              maxLength={MAX_LENGTH}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) save();
                if (event.key === "Escape") setEditing(false);
              }}
              rows={3}
            />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>
                {t("common.cancel")}
              </Button>
              <Button size="sm" loading={updateComment.isPending} onClick={save}>
                {t("common.save")}
              </Button>
            </div>
          </div>
        ) : (
          <div className="mt-0.5 rounded-md bg-muted/40 px-3 py-2">
            <Markdown content={comment.body} />
          </div>
        )}
      </div>
    </li>
  );
}

function CommentComposer({ taskId }: { taskId: string }) {
  const t = useTranslations();
  const { user } = useWorkspace();
  const { members } = useProjectContext();
  const createComment = useCreateComment(taskId);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [body, setBody] = useState("");
  // 已選擇的提及：顯示名稱 → user id
  const [mentions, setMentions] = useState<Map<string, string>>(new Map());
  // 目前游標前正在輸入的 @關鍵字（null = 沒有在輸入提及）
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [highlight, setHighlight] = useState(0);

  const suggestions = useMemo(() => {
    if (mentionQuery === null) return [];
    const keyword = mentionQuery.toLowerCase();
    return members
      .filter((member) => member.user_id !== user.id && memberName(member))
      .filter((member) =>
        [member.profile?.full_name, member.profile?.email].some((value) => value?.toLowerCase().includes(keyword)),
      )
      .slice(0, 6);
  }, [mentionQuery, members, user.id]);

  /** 依游標位置判斷是否正在輸入 @提及 */
  function detectMention(value: string, caret: number): void {
    const match = /(?:^|\s)@([^\s@]{0,30})$/.exec(value.slice(0, caret));
    setMentionQuery(match ? (match[1] ?? "") : null);
    setHighlight(0);
  }

  function insertMention(member: MemberWithProfile): void {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const caret = textarea.selectionStart;
    const before = body.slice(0, caret).replace(/@([^\s@]{0,30})$/, "");
    const name = memberName(member);
    const inserted = `@${name} `;
    const next = `${before}${inserted}${body.slice(caret)}`;
    setBody(next);
    setMentions((current) => new Map(current).set(name, member.user_id));
    setMentionQuery(null);
    requestAnimationFrame(() => {
      textarea.focus();
      const position = before.length + inserted.length;
      textarea.setSelectionRange(position, position);
    });
  }

  function submit(): void {
    const trimmed = body.trim();
    if (!trimmed) return;
    // 只保留內文中仍存在的提及（使用者可能刪掉了）
    const mentionedUserIds = [...mentions.entries()]
      .filter(([name]) => hasMention(trimmed, name))
      .map(([, id]) => id);
    createComment.mutate(
      { body: trimmed.slice(0, MAX_LENGTH), mentionedUserIds: [...new Set(mentionedUserIds)] },
      {
        onSuccess: () => {
          setBody("");
          setMentions(new Map());
        },
        onError: (error) => toast.error(t(toErrorKey(error))),
      },
    );
  }

  return (
    <div className="relative space-y-2">
      <Textarea
        ref={textareaRef}
        value={body}
        maxLength={MAX_LENGTH}
        onChange={(event) => {
          setBody(event.target.value);
          detectMention(event.target.value, event.target.selectionStart);
        }}
        onKeyDown={(event) => {
          if (suggestions.length > 0) {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setHighlight((value) => (value + 1) % suggestions.length);
              return;
            }
            if (event.key === "ArrowUp") {
              event.preventDefault();
              setHighlight((value) => (value - 1 + suggestions.length) % suggestions.length);
              return;
            }
            if (event.key === "Enter" || event.key === "Tab") {
              event.preventDefault();
              const member = suggestions[highlight];
              if (member) insertMention(member);
              return;
            }
            if (event.key === "Escape") {
              setMentionQuery(null);
              return;
            }
          }
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) submit();
        }}
        onBlur={() => setTimeout(() => setMentionQuery(null), 150)}
        rows={3}
        placeholder={t("comments.placeholder")}
        aria-label={t("comments.placeholder")}
        aria-autocomplete="list"
        aria-expanded={suggestions.length > 0}
      />

      {suggestions.length > 0 && (
        <ul
          role="listbox"
          aria-label={t("comments.mentionSuggestions")}
          className="absolute bottom-full left-0 z-50 mb-1 w-64 rounded-md border bg-popover p-1 shadow-lg"
        >
          {suggestions.map((member, index) => (
            <li key={member.user_id} role="option" aria-selected={index === highlight}>
              <button
                type="button"
                onMouseDown={(event) => {
                  // 防止 textarea 失焦
                  event.preventDefault();
                  insertMention(member);
                }}
                className={`flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm ${
                  index === highlight ? "bg-accent" : "hover:bg-accent"
                }`}
              >
                <UserAvatar name={memberName(member)} avatarUrl={member.profile?.avatar_url} className="h-5 w-5 text-[9px]" />
                <span className="truncate">{memberName(member)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] text-muted-foreground">{t("comments.hint")}</p>
        <Button size="sm" onClick={submit} loading={createComment.isPending} disabled={!body.trim()}>
          {t("comments.send")}
        </Button>
      </div>
    </div>
  );
}
