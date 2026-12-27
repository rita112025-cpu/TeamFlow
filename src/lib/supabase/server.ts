// =============================================================================
// Supabase 伺服器端 Client
// -----------------------------------------------------------------------------
// 用於 Server Component、Server Action、Route Handler。
// 以「目前登入者」身分查詢，RLS 照常生效。
//
// 注意：Server Component 不能寫 cookie，setAll 會丟錯；這裡吞掉該錯誤是 Supabase
// 官方建議做法，因為 middleware 已經負責刷新 session 並寫回 cookie。
// =============================================================================
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { getPublicEnv } from "@/lib/env";
import type { Database } from "@/types/database";

export async function createClient() {
  // 先呼叫 cookies()：讓 Next.js 判定此頁為動態頁，build 時不會嘗試預先產生
  const cookieStore = await cookies();
  const env = getPublicEnv();

  return createServerClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // 在 Server Component 中呼叫時無法寫 cookie，交由 middleware 處理
        }
      },
    },
  });
}
