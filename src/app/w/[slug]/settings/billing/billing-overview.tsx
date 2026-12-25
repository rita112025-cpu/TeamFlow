// =============================================================================
// BillingOverview：帳單頁（Client Component）
// -----------------------------------------------------------------------------
// - 目前方案 / 狀態提示 / 用量 / 方案卡片（月付年付切換）
// - 只有 Owner 能升級或開啟 Portal；Admin 只能檢視
// - ?checkout=success 只用來顯示「處理中」並輪詢，不修改任何資料；
//   方案變更一律由 Webhook 寫入
// =============================================================================
"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { AlertTriangle, ExternalLink, Info, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import { useSubscription, useWorkspaceUsage } from "@/hooks/queries/use-subscription";
import { PLANS, PLAN_ORDER, type BillingInterval, type PlanTier } from "@/lib/plans";
import { cn, formatBytes } from "@/lib/utils";

import { createCheckoutSession, createPortalSession } from "./actions";

const POLL_INTERVAL_MS = 3000;
const POLL_MAX_TIMES = 10;

/** 用量列：已用 / 上限與進度條；limit 為 null 代表無限 */
function UsageRow({ label, used, limit, display }: { label: string; used: number; limit: number | null; display?: string }) {
  const t = useTranslations("billing");
  const ratio = limit === null || limit === 0 ? 0 : Math.min(used / limit, 1);
  const full = limit !== null && used >= limit;
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between text-sm">
        <span>{label}</span>
        <span className={cn("tabular-nums text-muted-foreground", full && "font-medium text-destructive")}>
          {display ?? used} / {limit === null ? t("unlimited") : limit}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="presentation">
        <div
          className={cn("h-full rounded-full transition-all", full ? "bg-destructive" : "bg-primary")}
          style={{ width: `${ratio * 100}%` }}
        />
      </div>
    </div>
  );
}

export function BillingOverview() {
  const t = useTranslations("billing");
  const tErrors = useTranslations();
  const format = useFormatter();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { workspace, can } = useWorkspace();
  const canManage = can("manageBilling");

  const subscriptionQuery = useSubscription(workspace.id, true);
  const usageQuery = useWorkspaceUsage(workspace.id, true);
  const subscription = subscriptionQuery.data;

  const [interval, setInterval_] = useState<BillingInterval>("month");
  const [pendingAction, setPendingAction] = useState<string | null>(null);

  // 結帳成功回跳：輪詢訂閱直到方案改變（最多 10 次），並重新整理 server 端的 workspace.plan
  const checkoutResult = searchParams.get("checkout");
  const [polling, setPolling] = useState(checkoutResult === "success");
  const initialPlan = useRef<PlanTier | null>(null);
  const pollCount = useRef(0);
  const { refetch: refetchSubscription } = subscriptionQuery;

  useEffect(() => {
    if (!polling) return;
    const timer = window.setInterval(() => {
      pollCount.current += 1;
      void refetchSubscription();
      if (pollCount.current >= POLL_MAX_TIMES) setPolling(false);
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [polling, refetchSubscription]);

  const currentPlan = subscription?.plan ?? workspace.plan;
  useEffect(() => {
    if (!subscription) return;
    if (initialPlan.current === null) {
      initialPlan.current = subscription.plan;
      return;
    }
    if (polling && subscription.plan !== initialPlan.current) {
      setPolling(false);
      router.refresh();
      void usageQuery.refetch();
    }
  }, [subscription, polling, router, usageQuery]);

  async function startCheckout(plan: "pro" | "team"): Promise<void> {
    setPendingAction(plan);
    const result = await createCheckoutSession({ workspaceId: workspace.id, plan, interval });
    if (!result.ok) {
      setPendingAction(null);
      toast.error(tErrors(result.error));
      return;
    }
    window.location.assign(result.data.url);
  }

  async function openPortal(): Promise<void> {
    setPendingAction("portal");
    const result = await createPortalSession({ workspaceId: workspace.id });
    if (!result.ok) {
      setPendingAction(null);
      toast.error(tErrors(result.error));
      return;
    }
    window.location.assign(result.data.url);
  }

  if (subscriptionQuery.isLoading) {
    return (
      <div className="space-y-6" role="status" aria-live="polite">
        <Skeleton className="h-40 w-full rounded-lg" />
        <Skeleton className="h-48 w-full rounded-lg" />
        <Skeleton className="h-64 w-full rounded-lg" />
      </div>
    );
  }

  const limits = PLANS[currentPlan].limits;
  const periodEnd = subscription?.current_period_end
    ? format.dateTime(new Date(subscription.current_period_end), { dateStyle: "medium" })
    : null;
  const hasPaid = currentPlan !== "free";
  const usage = usageQuery.data;

  return (
    <div className="space-y-6">
      {checkoutResult === "success" && polling && (
        <Alert>
          <Loader2 className="animate-spin" aria-hidden />
          <p>{t("checkoutProcessing")}</p>
        </Alert>
      )}
      {checkoutResult === "canceled" && (
        <Alert>
          <Info aria-hidden />
          <p>{t("checkoutCanceled")}</p>
        </Alert>
      )}
      {subscription?.status === "past_due" && (
        <Alert variant="destructive">
          <AlertTriangle aria-hidden />
          <p>{t("pastDue")}</p>
        </Alert>
      )}
      {subscription?.cancel_at_period_end && periodEnd && (
        <Alert>
          <Info aria-hidden />
          <p>{t("cancelsOn", { date: periodEnd })}</p>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>{t("currentPlan")}</CardTitle>
            <Badge variant="secondary">{t(`plan.${currentPlan}`)}</Badge>
            {subscription && hasPaid && <Badge variant="outline">{t(`status.${subscription.status}`)}</Badge>}
          </div>
          <CardDescription>
            {hasPaid && subscription?.interval
              ? t("billedAs", {
                  interval: t(`interval.${subscription.interval}`),
                  date: periodEnd ?? "-",
                })
              : t("freeDescription")}
          </CardDescription>
        </CardHeader>
        {canManage && subscription?.stripe_customer_id && (
          <CardContent>
            <Button variant="outline" onClick={() => void openPortal()} disabled={pendingAction !== null}>
              {pendingAction === "portal" ? <Loader2 className="animate-spin" aria-hidden /> : <ExternalLink aria-hidden />}
              {t("managePortal")}
            </Button>
          </CardContent>
        )}
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("usage")}</CardTitle>
          <CardDescription>{t("usageDescription")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {usageQuery.isLoading || !usage ? (
            <>
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </>
          ) : (
            <>
              <UsageRow label={t("projects")} used={usage.activeProjects} limit={limits.projects} />
              <UsageRow
                label={t("membersWithInvites", { invites: usage.pendingInvitations })}
                used={usage.members + usage.pendingInvitations}
                limit={limits.members}
              />
              <UsageRow
                label={t("storage")}
                used={usage.storageBytes}
                limit={limits.storageMb * 1024 * 1024}
                display={formatBytes(usage.storageBytes)}
              />
            </>
          )}
        </CardContent>
      </Card>

      <section aria-labelledby="plans-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="plans-heading" className="text-base font-semibold">
            {t("plans")}
          </h2>
          <div className="inline-flex rounded-md border p-0.5" role="group" aria-label={t("intervalLabel")}>
            {(["month", "year"] as const).map((value) => (
              <Button
                key={value}
                size="sm"
                variant={interval === value ? "secondary" : "ghost"}
                aria-pressed={interval === value}
                onClick={() => setInterval_(value)}
              >
                {t(`interval.${value}`)}
              </Button>
            ))}
          </div>
        </div>

        {!canManage && (
          <Alert>
            <Info aria-hidden />
            <p>{t("ownerOnly")}</p>
          </Alert>
        )}

        <div className="grid gap-4 md:grid-cols-3">
          {PLAN_ORDER.map((tier) => {
            const plan = PLANS[tier];
            const price = interval === "month" ? plan.monthlyPrice : plan.yearlyPrice;
            const isCurrent = tier === currentPlan;
            return (
              <Card key={tier} className={cn(plan.highlighted && "border-primary")}>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    {t(`plan.${tier}`)}
                    {isCurrent && <Badge variant="secondary">{t("current")}</Badge>}
                  </CardTitle>
                  <CardDescription>
                    <span className="text-2xl font-semibold text-foreground">${price}</span>
                    <span> / {t(`perInterval.${interval}`)}</span>
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <ul className="space-y-1.5 text-sm text-muted-foreground">
                    <li>
                      {plan.limits.projects === null
                        ? t("limits.unlimitedProjects")
                        : t("limits.projects", { count: plan.limits.projects })}
                    </li>
                    <li>
                      {plan.limits.members === null
                        ? t("limits.unlimitedMembers")
                        : t("limits.members", { count: plan.limits.members })}
                    </li>
                    <li>{t("limits.storage", { size: formatBytes(plan.limits.storageMb * 1024 * 1024) })}</li>
                  </ul>
                  {tier !== "free" && !hasPaid && (
                    <Button
                      className="w-full"
                      variant={plan.highlighted ? "default" : "outline"}
                      disabled={!canManage || pendingAction !== null}
                      onClick={() => void startCheckout(tier)}
                    >
                      {pendingAction === tier && <Loader2 className="animate-spin" aria-hidden />}
                      {t("upgrade", { plan: t(`plan.${tier}`) })}
                    </Button>
                  )}
                  {tier !== "free" && hasPaid && !isCurrent && canManage && (
                    <Button className="w-full" variant="outline" onClick={() => void openPortal()} disabled={pendingAction !== null}>
                      {t("changeInPortal")}
                    </Button>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>
    </div>
  );
}
