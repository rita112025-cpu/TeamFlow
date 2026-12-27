// =============================================================================
// 邀請 Server Actions
// acceptInvitation：呼叫資料庫 RPC accept_invitation（驗證 token、成員上限、Email 比對），
// 成功後導向該 workspace。
// =============================================================================
"use server";

import { redirect } from "next/navigation";

import { fail, mapDbError, type ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";

export async function acceptInvitation(token: string): Promise<ActionResult> {
  if (!token) return fail("errors.invitationNotFound");

  const supabase = await createClient();
  const { data: workspaceId, error } = await supabase.rpc("accept_invitation", { p_token: token });
  if (error || !workspaceId) return fail(mapDbError(error));

  const { data: workspace, error: wsError } = await supabase
    .from("workspaces")
    .select("slug")
    .eq("id", workspaceId)
    .single();
  if (wsError || !workspace) return fail("errors.unknown");

  redirect(`/w/${workspace.slug}`);
}
