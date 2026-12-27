// =============================================================================
// Billing Server Actions
// -----------------------------------------------------------------------------
// createCheckoutSession：Owner 升級（Stripe Checkout）
// createPortalSession：Owner 管理付款方式、換方案、取消（Stripe Customer Portal）
// 安全重點：
// - Owner 身分一律在伺服器端用 RLS 查資料庫確認，不信任前端傳入的角色
// - success / cancel / return URL 由伺服器組成，不接受前端傳入網址
// - 方案變更只由 Webhook 寫入，這裡不修改 subscriptions.plan
// =============================================================================
"use server";

import { z } from "zod";

import { fail, ok, type ActionResult } from "@/lib/action-result";
import { getCurrentUser, getSiteUrl } from "@/lib/auth";
import { priceIdFor } from "@/lib/stripe/prices";
import { getStripe } from "@/lib/stripe/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const checkoutSchema = z.object({
  workspaceId: z.string().uuid(),
  plan: z.enum(["pro", "team"]),
  interval: z.enum(["month", "year"]),
});

const portalSchema = z.object({ workspaceId: z.string().uuid() });

export type CheckoutInput = z.infer<typeof checkoutSchema>;

interface OwnerContext {
  userId: string;
  email: string;
  workspace: { id: string; name: string; slug: string };
}

/** 確認登入、未停用、且為該 workspace 的 Owner；失敗回傳 i18n key */
async function requireOwner(workspaceId: string): Promise<OwnerContext | { error: string }> {
  const current = await getCurrentUser();
  if (!current) return { error: "errors.authRequired" };
  if (current.profile.is_disabled) return { error: "errors.accountDisabled" };

  const supabase = await createClient();
  const [memberResult, workspaceResult] = await Promise.all([
    supabase
      .from("workspace_members")
      .select("role")
      .eq("workspace_id", workspaceId)
      .eq("user_id", current.id)
      .maybeSingle(),
    supabase.from("workspaces").select("id, name, slug").eq("id", workspaceId).maybeSingle(),
  ]);

  if (memberResult.error || workspaceResult.error) {
    console.error("Billing：讀取成員資料失敗", memberResult.error?.message, workspaceResult.error?.message);
    return { error: "errors.unknown" };
  }
  if (memberResult.data?.role !== "owner" || !workspaceResult.data) return { error: "errors.permissionDenied" };

  return { userId: current.id, email: current.email, workspace: workspaceResult.data };
}

const PAID_STATUSES = ["active", "trialing", "past_due", "unpaid"];

export async function createCheckoutSession(input: CheckoutInput): Promise<ActionResult<{ url: string }>> {
  const parsed = checkoutSchema.safeParse(input);
  if (!parsed.success) return fail("errors.invalidInput");
  const { workspaceId, plan, interval } = parsed.data;

  const owner = await requireOwner(workspaceId);
  if ("error" in owner) return fail(owner.error);

  try {
    const stripe = getStripe();
    const priceId = priceIdFor(plan, interval);
    // Owner 檢查已通過，之後才用 service role 讀寫 subscriptions
    const admin = createAdminClient();

    const { data: sub, error: subError } = await admin
      .from("subscriptions")
      .select("plan, status, cancel_at_period_end, stripe_customer_id")
      .eq("workspace_id", workspaceId)
      .maybeSingle();
    if (subError || !sub) {
      console.error("Billing：讀取 subscriptions 失敗", subError?.message);
      return fail("errors.unknown");
    }

    // 已有仍在計費的付費訂閱 → 改走 Portal（避免重複訂閱）
    if (sub.plan !== "free" && PAID_STATUSES.includes(sub.status)) return fail("errors.alreadySubscribed");

    let customerId = sub.stripe_customer_id;
    if (!customerId) {
      const customer = await stripe.customers.create(
        { email: owner.email, name: owner.workspace.name, metadata: { workspace_id: workspaceId } },
        // 兩個分頁同時按升級時，Stripe 只會建立一個 customer
        { idempotencyKey: `ws-customer-${workspaceId}` },
      );
      customerId = customer.id;

      const { data: updated, error: updateError } = await admin
        .from("subscriptions")
        .update({ stripe_customer_id: customerId })
        .eq("workspace_id", workspaceId)
        .is("stripe_customer_id", null)
        .select("stripe_customer_id");
      if (updateError) throw new Error(updateError.message);

      // 已被另一個請求寫入：改用資料庫裡的值
      if (!updated || updated.length === 0) {
        const { data: existing, error: rereadError } = await admin
          .from("subscriptions")
          .select("stripe_customer_id")
          .eq("workspace_id", workspaceId)
          .maybeSingle();
        if (rereadError || !existing?.stripe_customer_id) throw new Error(rereadError?.message ?? "customer 遺失");
        customerId = existing.stripe_customer_id;
      }
    }

    const site = await getSiteUrl();
    const base = `${site}/w/${owner.workspace.slug}/settings/billing`;
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      line_items: [{ price: priceId, quantity: 1 }],
      client_reference_id: workspaceId,
      subscription_data: { metadata: { workspace_id: workspaceId } },
      success_url: `${base}?checkout=success`,
      cancel_url: `${base}?checkout=canceled`,
    });
    if (!session.url) throw new Error("Checkout session 沒有 url");

    return ok({ url: session.url });
  } catch (error) {
    console.error("建立 Checkout 失敗", error instanceof Error ? error.message : error);
    return fail("errors.billingUnavailable");
  }
}

export async function createPortalSession(input: { workspaceId: string }): Promise<ActionResult<{ url: string }>> {
  const parsed = portalSchema.safeParse(input);
  if (!parsed.success) return fail("errors.invalidInput");

  const owner = await requireOwner(parsed.data.workspaceId);
  if ("error" in owner) return fail(owner.error);

  try {
    const { data: sub, error } = await createAdminClient()
      .from("subscriptions")
      .select("stripe_customer_id")
      .eq("workspace_id", owner.workspace.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!sub?.stripe_customer_id) return fail("errors.noBillingAccount");

    const session = await getStripe().billingPortal.sessions.create({
      customer: sub.stripe_customer_id,
      return_url: `${await getSiteUrl()}/w/${owner.workspace.slug}/settings/billing`,
    });
    return ok({ url: session.url });
  } catch (error) {
    console.error("建立 Portal 失敗", error instanceof Error ? error.message : error);
    return fail("errors.billingUnavailable");
  }
}
