// =============================================================================
// POST /api/stripe/webhook：Stripe 事件 → 訂閱與方案同步
// -----------------------------------------------------------------------------
// 安全與正確性重點（規格 03-billing §4.4）：
// 1. 以 request.text() 取原始 body，簽章驗證在任何資料處理之前
// 2. 一律用 subscriptions.retrieve 重新讀取最新狀態（事件可能亂序），不信任事件內的物件
// 3. workspace 對應：subscription.metadata.workspace_id，沒有時以 customer 反查；
//    兩者都有但不一致 → 500 拒絕；兩者都查不到 → 200 並存入待處理清單（B-D7）
// 4. 只透過 apply_stripe_event（單一交易）寫入；失敗回 500 讓 Stripe 重送
// =============================================================================
import { NextResponse, type NextRequest } from "next/server";
import type Stripe from "stripe";
import { z } from "zod";

import { getStripeEnv } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { customerIdOf, toSyncArgs } from "@/lib/stripe/sync";
import { getStripe } from "@/lib/stripe/server";
import type { Json } from "@/types/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HANDLED_EVENTS = new Set([
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "invoice.payment_failed",
]);

const uuidSchema = z.string().uuid();

/** 從事件取出要重新讀取的 subscription id（與付款失敗通知內容） */
function extractSubscriptionRef(event: Stripe.Event): { subscriptionId: string | null; notify: Json | null } {
  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object;
      if (session.mode !== "subscription") return { subscriptionId: null, notify: null };
      const sub = session.subscription;
      return { subscriptionId: typeof sub === "string" ? sub : (sub?.id ?? null), notify: null };
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      return { subscriptionId: event.data.object.id, notify: null };
    case "invoice.payment_failed": {
      const invoice = event.data.object;
      const sub = invoice.subscription;
      return {
        subscriptionId: typeof sub === "string" ? sub : (sub?.id ?? null),
        notify: {
          invoice_id: invoice.id ?? null,
          amount_due: invoice.amount_due,
          currency: invoice.currency,
          hosted_invoice_url: invoice.hosted_invoice_url ?? null,
        },
      };
    }
    default:
      return { subscriptionId: null, notify: null };
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const signature = request.headers.get("stripe-signature");
  const body = await request.text();

  let event: Stripe.Event;
  try {
    if (!signature) throw new Error("missing signature");
    event = getStripe().webhooks.constructEvent(body, signature, getStripeEnv().STRIPE_WEBHOOK_SECRET);
  } catch (error) {
    console.error("Stripe webhook 簽章驗證失敗", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "invalid_signature" }, { status: 400 });
  }

  if (!HANDLED_EVENTS.has(event.type)) {
    return NextResponse.json({ received: true, ignored: true });
  }

  try {
    const { subscriptionId, notify } = extractSubscriptionRef(event);
    // 例如非訂閱模式的 checkout、沒有訂閱的 invoice：沒有東西要同步
    if (!subscriptionId) return NextResponse.json({ received: true, ignored: true });

    const subscription = await getStripe().subscriptions.retrieve(subscriptionId);
    const customerId = customerIdOf(subscription.customer);
    const supabase = createAdminClient();

    // ---------- 對應 workspace ----------
    const metaParsed = uuidSchema.safeParse(subscription.metadata?.workspace_id);
    const metaWorkspaceId = metaParsed.success ? metaParsed.data : null;

    let customerWorkspaceId: string | null = null;
    if (customerId) {
      const { data, error } = await supabase
        .from("subscriptions")
        .select("workspace_id")
        .eq("stripe_customer_id", customerId)
        .maybeSingle();
      if (error) throw new Error(`customer 反查失敗：${error.message}`);
      customerWorkspaceId = data?.workspace_id ?? null;
    }

    if (metaWorkspaceId && customerWorkspaceId && metaWorkspaceId !== customerWorkspaceId) {
      console.error("Stripe webhook：workspace 對應不一致", event.id, metaWorkspaceId, customerWorkspaceId);
      return NextResponse.json({ error: "workspace_mismatch" }, { status: 500 });
    }

    const workspaceId = metaWorkspaceId ?? customerWorkspaceId;
    if (!workspaceId) {
      console.error("Stripe webhook：無法對應 workspace", event.id, "customer", customerId);
      const { error } = await supabase
        .from("stripe_unmatched_events")
        .upsert(
          { event_id: event.id, type: event.type, customer_id: customerId, subscription_id: subscription.id },
          { onConflict: "event_id", ignoreDuplicates: true },
        );
      if (error) throw new Error(`寫入待處理清單失敗：${error.message}`);
      return NextResponse.json({ received: true, unmatched: true });
    }

    // ---------- 換算狀態 ----------
    const args = toSyncArgs(subscription);
    if (!args) {
      console.error("Stripe webhook：未知的 price 或缺少 customer", event.id, subscription.items.data[0]?.price.id);
      return NextResponse.json({ error: "unknown_price" }, { status: 500 });
    }

    const { data: result, error } = await supabase.rpc("apply_stripe_event", {
      p_event_id: event.id,
      p_event_type: event.type,
      p_workspace_id: workspaceId,
      p_sync: true,
      p_customer_id: args.customerId,
      p_subscription_id: args.subscriptionId,
      p_price_id: args.priceId,
      p_plan: args.plan,
      p_interval: args.interval,
      p_status: args.status,
      p_period_start: args.periodStart,
      p_period_end: args.periodEnd,
      p_cancel_at_period_end: args.cancelAtPeriodEnd,
      p_canceled_at: args.canceledAt,
      p_notify_payload: notify,
    });
    if (error) throw new Error(`apply_stripe_event 失敗：${error.message}`);

    return NextResponse.json({ received: true, result });
  } catch (error) {
    // 暫時性錯誤（Stripe API、資料庫）→ 500，Stripe 會重送
    console.error("Stripe webhook 處理失敗", event.id, event.type, error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "processing_failed" }, { status: 500 });
  }
}
