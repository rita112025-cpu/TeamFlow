// =============================================================================
// Supabase Service Role Client（繞過 RLS）
// -----------------------------------------------------------------------------
// ⚠️ 只能在伺服器端使用，且只用於以下情境：
//   1. Stripe webhook 更新 subscriptions / workspaces.plan
//   2. Admin 後台（呼叫前必須先確認登入者 is_platform_admin = true）
//   3. 停用使用者時呼叫 auth.admin API
// "server-only" 會讓任何 Client Component 誤 import 時直接 build 失敗。
// =============================================================================
import "server-only";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";

import { getPublicEnv, getServiceRoleKey } from "@/lib/env";
import type { Database } from "@/types/database";

export function createAdminClient() {
  const env = getPublicEnv();

  return createSupabaseClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, getServiceRoleKey(), {
    auth: {
      // service role 不需要 session，關閉自動刷新與保存
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
