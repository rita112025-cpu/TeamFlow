// =============================================================================
// PresenceAvatars：正在查看同一個專案 / 任務的人（疊在一起的頭貼）
// 名稱與頭貼由成員清單查出，不使用 presence 傳來的內容（見 presence-provider）。
// =============================================================================
"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";

import { UserAvatar } from "@/components/shared/user-avatar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import { useMembers } from "@/hooks/queries/use-members";
import { cn } from "@/lib/utils";

interface PresenceAvatarsProps {
  userIds: string[];
  /** 最多顯示幾個頭貼，其餘合併成 +N */
  max?: number;
  className?: string;
}

export function PresenceAvatars({ userIds, max = 4, className }: PresenceAvatarsProps) {
  const t = useTranslations("presence");
  const { workspace } = useWorkspace();
  const { data: members } = useMembers(workspace.id);

  const people = useMemo(() => {
    const byId = new Map((members ?? []).map((member) => [member.user_id, member]));
    // 只顯示查得到的成員（剛被移出的人不顯示）
    return userIds.flatMap((id) => {
      const member = byId.get(id);
      return member ? [{ id, name: member.profile?.full_name ?? member.profile?.email ?? "", avatarUrl: member.profile?.avatar_url ?? null }] : [];
    });
  }, [members, userIds]);

  if (people.length === 0) return null;

  const shown = people.slice(0, max);
  const hidden = people.length - shown.length;
  const names = people.map((person) => person.name).join("、");

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div className={cn("flex items-center -space-x-2", className)} role="img" aria-label={t("viewing", { names })}>
          {shown.map((person) => (
            <UserAvatar
              key={person.id}
              name={person.name}
              avatarUrl={person.avatarUrl}
              className="h-6 w-6 border-2 border-background text-[9px] ring-1 ring-emerald-500/60"
            />
          ))}
          {hidden > 0 && (
            <span className="z-10 flex h-6 min-w-6 items-center justify-center rounded-full border-2 border-background bg-muted px-1 text-[10px] font-medium">
              +{hidden}
            </span>
          )}
        </div>
      </TooltipTrigger>
      <TooltipContent>{t("viewing", { names })}</TooltipContent>
    </Tooltip>
  );
}
