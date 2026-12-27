// =============================================================================
// Onboarding Server Actions
// createWorkspace：建立 workspace。成員（owner）與 free 訂閱由資料庫 trigger 自動建立。
// =============================================================================
"use server";

import { redirect } from "next/navigation";

import { PG_UNIQUE_VIOLATION, fail, mapDbError, type ActionResult } from "@/lib/action-result";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createWorkspaceSchema, type CreateWorkspaceInput } from "@/lib/validations/workspace";

export async function createWorkspace(input: CreateWorkspaceInput): Promise<ActionResult> {
  const parsed = createWorkspaceSchema.safeParse(input);
  if (!parsed.success) return fail("errors.invalidInput");

  const current = await getCurrentUser();
  if (!current) return fail("errors.authRequired");
  if (current.profile.is_disabled) return fail("errors.accountDisabled");

  const supabase = await createClient();
  const { error } = await supabase.from("workspaces").insert({
    name: parsed.data.name,
    slug: parsed.data.slug,
    owner_id: current.id,
  });

  if (error) {
    // slug 唯一索引衝突 → 網址已被使用
    if (error.code === PG_UNIQUE_VIOLATION) return fail("errors.slugTaken");
    console.error("建立 workspace 失敗", error.message);
    return fail(mapDbError(error));
  }

  redirect(`/w/${parsed.data.slug}`);
}
