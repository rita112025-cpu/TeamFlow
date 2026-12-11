// =============================================================================
// Supabase 瀏覽器端 Client
// -----------------------------------------------------------------------------
// 用於 Client Component：TanStack Query 的查詢、Realtime 訂閱、Storage 上傳。
// @supabase/ssr 會把 session 存在 cookie，讓 Server Component / middleware 也讀得到。
// 整個瀏覽器分頁共用同一個實例（singleton），避免重複建立 Realtime 連線。
// =============================================================================
import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

import { getPublicEnv } from "@/lib/env";
import type { Database } from "@/types/database";

export type TypedSupabaseClient = SupabaseClient<Database>;

let browserClient: TypedSupabaseClient | null = null;

export function createClient(): TypedSupabaseClient {
  if (browserClient) return browserClient;

  const env = getPublicEnv();
  browserClient = createBrowserClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  return browserClient;
}
