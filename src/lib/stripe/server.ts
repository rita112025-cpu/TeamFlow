// =============================================================================
// Stripe SDK 單例（只能在伺服器端使用）
// 不指定 apiVersion，使用 SDK 內建版本；升級 stripe 套件時一併檢查用到的欄位。
// =============================================================================
import "server-only";
import Stripe from "stripe";

import { getStripeEnv } from "@/lib/env";

let client: Stripe | null = null;

/** 取得 Stripe client；環境變數缺漏時丟出錯誤（呼叫端轉成 errors.billingUnavailable） */
export function getStripe(): Stripe {
  if (client) return client;
  client = new Stripe(getStripeEnv().STRIPE_SECRET_KEY);
  return client;
}
