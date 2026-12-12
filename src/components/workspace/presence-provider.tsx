// =============================================================================
// PresenceProvider：Workspace 內的線上狀態（Supabase Realtime Presence）
// -----------------------------------------------------------------------------
// - channel 名稱 `workspace:{id}`，使用 private channel，
//   能不能加入由 realtime.messages 的 RLS 決定（只有該 workspace 成員，見 migration 000008）
// - presence 只傳 user_id / 所在專案 / 所在任務；顯示名稱與頭貼一律由成員清單查出，
//   不信任 presence 內容，避免有人偽造別人的名字
// - 同一個人開多個分頁會有多筆 presence，這裡依 user_id 去重
// =============================================================================
"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";

import { createClient } from "@/lib/supabase/client";

import { useWorkspace } from "./workspace-provider";

export interface PresenceLocation {
  projectId: string | null;
  taskId: string | null;
}

interface PresenceMeta {
  user_id: string;
  project_id: string | null;
  task_id: string | null;
}

interface PresenceContextValue {
  /** 設定自己目前所在的專案 / 任務 */
  setLocation: (location: PresenceLocation) => void;
  /** 符合條件的線上使用者 id（不含自己、已去重） */
  viewers: (where: { projectId?: string; taskId?: string }) => string[];
  /** 目前線上的使用者 id（含自己、已去重） */
  onlineUserIds: string[];
}

const EMPTY_LOCATION: PresenceLocation = { projectId: null, taskId: null };

const PresenceContext = createContext<PresenceContextValue | null>(null);

function isPresenceMeta(value: unknown): value is PresenceMeta {
  return typeof value === "object" && value !== null && typeof (value as PresenceMeta).user_id === "string";
}

export function PresenceProvider({ children }: { children: React.ReactNode }) {
  const { workspace, user } = useWorkspace();
  const [entries, setEntries] = useState<PresenceMeta[]>([]);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const subscribedRef = useRef(false);
  const locationRef = useRef<PresenceLocation>(EMPTY_LOCATION);

  const track = useCallback((): void => {
    const channel = channelRef.current;
    if (!channel || !subscribedRef.current) return;
    const { projectId, taskId } = locationRef.current;
    channel
      .track({ user_id: user.id, project_id: projectId, task_id: taskId } satisfies PresenceMeta)
      .then((status) => {
        if (status !== "ok") console.warn(`更新線上狀態失敗：${status}`);
      })
      .catch((error: unknown) => console.warn("更新線上狀態失敗", error));
  }, [user.id]);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase.channel(`workspace:${workspace.id}`, {
      config: { private: true, presence: { key: user.id } },
    });
    channelRef.current = channel;

    channel
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState<PresenceMeta>();
        setEntries(Object.values(state).flat().filter(isPresenceMeta));
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          subscribedRef.current = true;
          track();
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          subscribedRef.current = false;
          console.warn(`線上狀態連線異常：${status}`);
        }
      });

    return () => {
      subscribedRef.current = false;
      channelRef.current = null;
      setEntries([]);
      void supabase.removeChannel(channel);
    };
  }, [workspace.id, user.id, track]);

  const setLocation = useCallback(
    (location: PresenceLocation): void => {
      const current = locationRef.current;
      if (current.projectId === location.projectId && current.taskId === location.taskId) return;
      locationRef.current = location;
      track();
    },
    [track],
  );

  const value = useMemo<PresenceContextValue>(() => {
    const unique = (ids: string[]): string[] => [...new Set(ids)];
    return {
      setLocation,
      onlineUserIds: unique(entries.map((entry) => entry.user_id)),
      viewers: ({ projectId, taskId }) =>
        unique(
          entries
            .filter(
              (entry) =>
                entry.user_id !== user.id &&
                (!projectId || entry.project_id === projectId) &&
                (!taskId || entry.task_id === taskId),
            )
            .map((entry) => entry.user_id),
        ),
    };
  }, [entries, setLocation, user.id]);

  return <PresenceContext.Provider value={value}>{children}</PresenceContext.Provider>;
}

export function usePresence(): PresenceContextValue {
  const context = useContext(PresenceContext);
  if (!context) throw new Error("usePresence 必須在 PresenceProvider 內使用");
  return context;
}

/** 在頁面 / 元件掛載期間回報自己所在的專案與任務，卸載時清除 */
export function usePresenceLocation(projectId: string | null, taskId: string | null): void {
  const { setLocation } = usePresence();

  useEffect(() => {
    setLocation({ projectId, taskId });
  }, [projectId, taskId, setLocation]);

  useEffect(() => () => setLocation(EMPTY_LOCATION), [setLocation]);
}
