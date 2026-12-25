// =============================================================================
// Stripe 訂閱 → apply_stripe_event 參數
// -----------------------------------------------------------------------------
// 有效方案（規格 §3.3，B-D1 採建議值）：
//   active / trialing / past_due → 依 price 對應的付費方案（past_due 時 Stripe 仍在重試扣款）
//   unpaid / paused / canceled / incomplete / incomplete_expired → free
// =============================================================================
import "server-only";
import type Stripe from "stripe";

import type { BillingInterval, PlanTier } from "@/lib/plans";
import { planForPriceId } from "@/lib/stripe/prices";
import type { Enums } from "@/types/database";

export interface SubscriptionSyncArgs {
  customerId: string;
  subscriptionId: string;
  priceId: string;
  plan: PlanTier;
  interval: BillingInterval;
  status: Enums<"subscription_status">;
  periodStart: string | null;
  periodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  canceledAt: string | null;
}

const PAID_STATUSES: ReadonlySet<Stripe.Subscription.Status> = new Set(["active", "trialing", "past_due"]);

const toIso = (unixSeconds: number | null | undefined): string | null =>
  typeof unixSeconds === "number" ? new Date(unixSeconds * 1000).toISOString() : null;

/** 取出 customer id（可能是字串或展開的物件） */
export function customerIdOf(customer: Stripe.Subscription["customer"] | Stripe.Invoice["customer"]): string | null {
  if (!customer) return null;
  return typeof customer === "string" ? customer : customer.id;
}

/**
 * 換算成要寫入資料庫的狀態；price 不在 4 個 Price ID 內時回傳 null（呼叫端回 500 並記錄）。
 */
export function toSyncArgs(subscription: Stripe.Subscription): SubscriptionSyncArgs | null {
  const priceId = subscription.items.data[0]?.price.id;
  const customerId = customerIdOf(subscription.customer);
  if (!priceId || !customerId) return null;

  const mapped = planForPriceId(priceId);
  if (!mapped) return null;

  return {
    customerId,
    subscriptionId: subscription.id,
    priceId,
    plan: PAID_STATUSES.has(subscription.status) ? mapped.plan : "free",
    interval: mapped.interval,
    status: subscription.status,
    periodStart: toIso(subscription.current_period_start),
    periodEnd: toIso(subscription.current_period_end),
    cancelAtPeriodEnd: subscription.cancel_at_period_end,
    canceledAt: toIso(subscription.canceled_at),
  };
}
