// =============================================================================
// 全域 Client Providers
// -----------------------------------------------------------------------------
// - ThemeProvider：Dark Mode（next-themes，在 <html> 切換 class）
// - QueryClientProvider：TanStack Query 伺服器狀態快取
// - TooltipProvider：所有 Tooltip 共用延遲設定
// - Toaster：全域提示訊息
// =============================================================================
"use client";

import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";

import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";

/** 建立 QueryClient 的預設行為 */
function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // 有 Realtime 推送更新，不需要頻繁背景重抓
        staleTime: 30_000,
        // 切回分頁時重抓一次，補上斷線期間漏掉的變更
        refetchOnWindowFocus: true,
        retry: 1,
      },
    },
  });
}

export function Providers({ children }: { children: React.ReactNode }) {
  // 用 useState 確保每個瀏覽器分頁只建立一次 QueryClient，且不會在伺服器請求間共用
  const [queryClient] = useState(makeQueryClient);

  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider delayDuration={300}>
          {children}
          <Toaster />
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
