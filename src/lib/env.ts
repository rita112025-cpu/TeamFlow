// =============================================================================
// 環境變數讀取與驗證
// -----------------------------------------------------------------------------
// - 公開變數（NEXT_PUBLIC_*）：瀏覽器與伺服器都能用；必須寫成 process.env.X 的
//   完整字面量，Next.js 才會在建置時內嵌到前端 bundle。
// - 伺服器變數（service role、Stripe）：只能在伺服器端讀取，使用時才驗證（lazy），
//   這樣沒填 Stripe 金鑰也能 build 與開發其他功能。
// =============================================================================
import { z } from "zod";

const publicSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1),
  NEXT_PUBLIC_SITE_URL: z.string().url().default("http://localhost:3000"),
});

export type PublicEnv = z.infer<typeof publicSchema>;

let cachedPublicEnv: PublicEnv | null = null;

/** 讀取公開環境變數；缺少時丟出清楚的錯誤訊息 */
export function getPublicEnv(): PublicEnv {
  if (cachedPublicEnv) return cachedPublicEnv;

  const parsed = publicSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL || undefined,
  });

  if (!parsed.success) {
    throw new Error(
      `環境變數設定錯誤，請檢查 .env.local：${parsed.error.issues.map((issue) => issue.path.join(".")).join(", ")}`,
    );
  }

  cachedPublicEnv = parsed.data;
  return cachedPublicEnv;
}

const serverSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
});

const stripeSchema = z.object({
  STRIPE_SECRET_KEY: z.string().startsWith("sk_"),
  STRIPE_WEBHOOK_SECRET: z.string().startsWith("whsec_"),
  STRIPE_PRICE_PRO_MONTHLY: z.string().startsWith("price_"),
  STRIPE_PRICE_PRO_YEARLY: z.string().startsWith("price_"),
  STRIPE_PRICE_TEAM_MONTHLY: z.string().startsWith("price_"),
  STRIPE_PRICE_TEAM_YEARLY: z.string().startsWith("price_"),
});

export type StripeEnv = z.infer<typeof stripeSchema>;

/** 確保函式只在伺服器端被呼叫，避免把機密金鑰打包進前端 */
function assertServer(): void {
  if (typeof window !== "undefined") {
    throw new Error("伺服器環境變數不可在瀏覽器端讀取");
  }
}

/** 讀取 Supabase service role key（Admin 後台、Stripe webhook 使用） */
export function getServiceRoleKey(): string {
  assertServer();
  const parsed = serverSchema.safeParse({ SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY });
  if (!parsed.success) {
    throw new Error("缺少 SUPABASE_SERVICE_ROLE_KEY，請在 .env.local 設定");
  }
  return parsed.data.SUPABASE_SERVICE_ROLE_KEY;
}

/**
 * 讀取排程 API 的密鑰。Vercel Cron 會以 `Authorization: Bearer <CRON_SECRET>` 呼叫，
 * 沒設定時回傳 null（排程 API 一律拒絕）。
 */
export function getCronSecret(): string | null {
  assertServer();
  const value = process.env.CRON_SECRET;
  return value && value.length >= 16 ? value : null;
}

/** 讀取 Stripe 相關設定（計費模組使用） */
export function getStripeEnv(): StripeEnv {
  assertServer();
  const parsed = stripeSchema.safeParse({
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
    STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET,
    STRIPE_PRICE_PRO_MONTHLY: process.env.STRIPE_PRICE_PRO_MONTHLY,
    STRIPE_PRICE_PRO_YEARLY: process.env.STRIPE_PRICE_PRO_YEARLY,
    STRIPE_PRICE_TEAM_MONTHLY: process.env.STRIPE_PRICE_TEAM_MONTHLY,
    STRIPE_PRICE_TEAM_YEARLY: process.env.STRIPE_PRICE_TEAM_YEARLY,
  });
  if (!parsed.success) {
    throw new Error(
      `Stripe 環境變數設定錯誤：${parsed.error.issues.map((issue) => issue.path.join(".")).join(", ")}`,
    );
  }
  return parsed.data;
}
