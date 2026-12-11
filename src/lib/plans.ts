// =============================================================================
// 訂閱方案定義（定價頁、Billing 頁、Stripe Checkout 共用）
// -----------------------------------------------------------------------------
// 方案「上限」以資料庫 plan_limits 表為準（DB trigger 強制），
// 這裡的 limits 只用於畫面顯示，兩邊數值需保持一致。
// 年付 = 月付 × 10（送兩個月）。
// =============================================================================
import type { Enums } from "@/types/database";

export type PlanTier = Enums<"plan_tier">;
export type BillingInterval = Enums<"billing_interval">;

export interface PlanDefinition {
  tier: PlanTier;
  /** 月付價格（美元） */
  monthlyPrice: number;
  /** 年付總價（美元） */
  yearlyPrice: number;
  /** 顯示用上限；null 代表無限 */
  limits: {
    projects: number | null;
    members: number | null;
    storageMb: number;
  };
  /** 是否為推薦方案（定價頁強調） */
  highlighted: boolean;
}

export const PLANS: Record<PlanTier, PlanDefinition> = {
  free: {
    tier: "free",
    monthlyPrice: 0,
    yearlyPrice: 0,
    limits: { projects: 3, members: 5, storageMb: 500 },
    highlighted: false,
  },
  pro: {
    tier: "pro",
    monthlyPrice: 12,
    yearlyPrice: 120,
    limits: { projects: null, members: 20, storageMb: 10_240 },
    highlighted: true,
  },
  team: {
    tier: "team",
    monthlyPrice: 29,
    yearlyPrice: 290,
    limits: { projects: null, members: null, storageMb: 102_400 },
    highlighted: false,
  },
};

export const PLAN_ORDER: PlanTier[] = ["free", "pro", "team"];
