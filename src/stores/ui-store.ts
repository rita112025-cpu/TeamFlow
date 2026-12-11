// =============================================================================
// UI 狀態（Zustand）
// -----------------------------------------------------------------------------
// 只放「純介面」狀態；伺服器資料一律交給 TanStack Query。
// - sidebarCollapsed：桌機側邊欄是否收合（存在 localStorage，重新整理後保留）
// - mobileNavOpen：手機版側邊抽屜是否開啟（不保存）
//
// skipHydration：伺服器渲染時沒有 localStorage，若在建立 store 時立即讀取會造成
// SSR 與瀏覽器畫面不一致；改由 AppShell 掛載後呼叫 rehydrate()。
// =============================================================================
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

interface UiState {
  sidebarCollapsed: boolean;
  mobileNavOpen: boolean;
  toggleSidebar: () => void;
  setMobileNavOpen: (open: boolean) => void;
}

export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
      sidebarCollapsed: false,
      mobileNavOpen: false,
      toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
      setMobileNavOpen: (open) => set({ mobileNavOpen: open }),
    }),
    {
      name: "teamflow-ui",
      storage: createJSONStorage(() => localStorage),
      // 只保存收合狀態
      partialize: (state) => ({ sidebarCollapsed: state.sidebarCollapsed }),
      skipHydration: true,
    },
  ),
);
