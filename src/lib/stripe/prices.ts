// =============================================================================
// 方案 ↔ Stripe Price ID 對照（全專案唯一一處）
// =============================================================================
import "server-only";

import { getStripeEnv } from "@/lib/env";
import type { BillingInterval, PlanTier } from "@/lib/plans";

export type PaidPlan = Exclude<PlanTier, "free">;

export function priceIdFor(plan: PaidPlan, interval: BillingInterval): string {
  const env = getStripeEnv();
  const prices: Record<PaidPlan, Record<BillingInterval, string>> = {
    pro: { month: env.STRIPE_PRICE_PRO_MONTHLY, year: env.STRIPE_PRICE_PRO_YEARLY },
    team: { month: env.STRIPE_PRICE_TEAM_MONTHLY, year: env.STRIPE_PRICE_TEAM_YEARLY },
  };
  return prices[plan][interval];
}

/** Price ID → 方案與週期；不在清單內回傳 null */
export function planForPriceId(priceId: string): { plan: PaidPlan; interval: BillingInterval } | null {
  for (const plan of ["pro", "team"] as const) {
    for (const interval of ["month", "year"] as const) {
      if (priceIdFor(plan, interval) === priceId) return { plan, interval };
    }
  }
  return null;
}
