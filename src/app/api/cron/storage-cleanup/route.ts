// =============================================================================
// GET /api/cron/storage-cleanup：清除附件孤兒檔案（Vercel Cron 每天執行，見 vercel.json）
// -----------------------------------------------------------------------------
// 附件資料列被刪除（含任務 / 專案 / workspace 連帶刪除）後，Storage 上的實體檔案仍在，
// 而儲存額度是以實際檔案大小計算，因此必須定期清掉，否則用量不會下降。
//
// 流程：list_orphan_attachments()（只有 service role 能呼叫）找出沒有資料列、
//       上傳超過 1 小時的檔案 → 透過 Storage API 刪除（SQL 直接刪不會移除實體檔案）。
// 安全：必須帶 Authorization: Bearer <CRON_SECRET>，否則回 401。
// =============================================================================
import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

import { getCronSecret } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";

// 每次最多處理的批次數（每批 1000 個檔案），避免超過 Serverless 執行時間
const MAX_BATCHES = 10;
const BATCH_SIZE = 1000;

interface CleanupResult {
  removed: number;
}

export const dynamic = "force-dynamic";

/** 常數時間比對 Authorization header（先雜湊成等長，避免長度不同直接拋錯） */
function isAuthorized(header: string | null, secret: string): boolean {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(header ?? ""), digest(`Bearer ${secret}`));
}

export async function GET(request: NextRequest): Promise<NextResponse<CleanupResult | { error: string }>> {
  const secret = getCronSecret();
  if (!secret || !isAuthorized(request.headers.get("authorization"), secret)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const supabase = createAdminClient();
  let removed = 0;

  for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
    const { data, error } = await supabase.rpc("list_orphan_attachments", { p_limit: BATCH_SIZE });
    if (error) {
      console.error("查詢孤兒檔案失敗", error.message);
      return NextResponse.json({ error: "list_failed" }, { status: 500 });
    }

    const paths = (data ?? []).map((row) => row.name);
    if (paths.length === 0) break;

    const { error: removeError } = await supabase.storage.from("attachments").remove(paths);
    if (removeError) {
      console.error("刪除孤兒檔案失敗", removeError.message);
      return NextResponse.json({ error: "remove_failed" }, { status: 500 });
    }

    removed += paths.length;
    if (paths.length < BATCH_SIZE) break;
  }

  return NextResponse.json({ removed });
}
