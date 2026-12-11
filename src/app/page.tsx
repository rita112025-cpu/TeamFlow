// =============================================================================
// 首頁（Landing Page）
// 區塊：導覽列 → Hero（含看板預覽）→ 功能 → 價格 → 頁尾
// 純 Server Component，無任何資料請求，可被靜態快取。
// =============================================================================
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import {
  Bell,
  Check,
  Columns3,
  FileText,
  Radio,
  Search,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";

import { Logo } from "@/components/shared/logo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PLANS, PLAN_ORDER, type PlanTier } from "@/lib/plans";
import { cn, formatBytes } from "@/lib/utils";

/** 功能卡片設定：圖示 + 翻譯 key 前綴 */
const FEATURES: { icon: LucideIcon; key: string }[] = [
  { icon: Columns3, key: "board" },
  { icon: Radio, key: "realtime" },
  { icon: FileText, key: "docs" },
  { icon: Bell, key: "notify" },
  { icon: ShieldCheck, key: "roles" },
  { icon: Search, key: "search" },
];

export default async function LandingPage() {
  const t = await getTranslations();

  return (
    <div className="flex min-h-dvh flex-col">
      {/* ---------- 導覽列 ---------- */}
      <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur">
        <div className="container flex h-14 items-center justify-between">
          <Link href="/" aria-label="TeamFlow">
            <Logo />
          </Link>
          <nav className="flex items-center gap-1">
            <Button variant="ghost" size="sm" asChild className="hidden sm:inline-flex">
              <a href="#features">{t("common.features")}</a>
            </Button>
            <Button variant="ghost" size="sm" asChild className="hidden sm:inline-flex">
              <a href="#pricing">{t("common.pricing")}</a>
            </Button>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/login">{t("common.login")}</Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/signup">{t("common.signup")}</Link>
            </Button>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        {/* ---------- Hero ---------- */}
        <section className="relative overflow-hidden">
          {/* 背景淡格線，往下漸層消失 */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,hsl(var(--border))_1px,transparent_1px),linear-gradient(to_bottom,hsl(var(--border))_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:radial-gradient(ellipse_at_top,black_30%,transparent_70%)]"
          />
          <div className="container relative flex flex-col items-center pb-16 pt-20 text-center sm:pt-28">
            <Badge variant="outline" className="mb-6 gap-2 bg-background px-3 py-1">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-success" aria-hidden />
              {t("landing.badge")}
            </Badge>
            <h1 className="max-w-3xl text-balance text-4xl font-semibold tracking-tight sm:text-5xl lg:text-6xl">
              {t("landing.heroTitle")}
            </h1>
            <p className="mt-5 max-w-xl text-balance text-base text-muted-foreground sm:text-lg">
              {t("landing.heroSubtitle")}
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Button size="lg" asChild>
                <Link href="/signup">{t("common.getStarted")}</Link>
              </Button>
              <Button size="lg" variant="outline" asChild>
                <a href="#pricing">{t("landing.secondaryCta")}</a>
              </Button>
            </div>

            <BoardPreview />
          </div>
        </section>

        {/* ---------- 功能 ---------- */}
        <section id="features" className="scroll-mt-16 border-t bg-muted/30 py-20">
          <div className="container">
            <SectionHeading title={t("landing.featuresTitle")} subtitle={t("landing.featuresSubtitle")} />
            <div className="mt-12 grid gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map(({ icon: Icon, key }) => (
                <div key={key} className="bg-background p-6 transition-colors hover:bg-muted/40">
                  <Icon className="h-5 w-5 text-primary" aria-hidden />
                  <h3 className="mt-4 text-sm font-semibold">{t(`landing.feature.${key}Title`)}</h3>
                  <p className="mt-1.5 text-sm text-muted-foreground">{t(`landing.feature.${key}Desc`)}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ---------- 價格 ---------- */}
        <section id="pricing" className="scroll-mt-16 border-t py-20">
          <div className="container">
            <SectionHeading title={t("landing.pricingTitle")} subtitle={t("landing.pricingSubtitle")} />
            <div className="mx-auto mt-12 grid max-w-5xl gap-4 md:grid-cols-3">
              {PLAN_ORDER.map((tier) => (
                <PlanCard key={tier} tier={tier} />
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* ---------- 頁尾 ---------- */}
      <footer className="border-t py-8">
        <div className="container flex flex-col items-center justify-between gap-3 text-sm text-muted-foreground sm:flex-row">
          <Logo className="text-foreground" />
          <p>{t("landing.footer", { year: new Date().getFullYear() })}</p>
        </div>
      </footer>
    </div>
  );
}

/** 區塊標題 */
function SectionHeading({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <h2 className="text-balance text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h2>
      <p className="mt-3 text-muted-foreground">{subtitle}</p>
    </div>
  );
}

/** 價格卡片 */
async function PlanCard({ tier }: { tier: PlanTier }) {
  const t = await getTranslations();
  const plan = PLANS[tier];

  const items = [
    plan.limits.projects === null
      ? t("landing.plan.unlimitedProjects")
      : t("landing.plan.projects", { count: plan.limits.projects }),
    plan.limits.members === null
      ? t("landing.plan.unlimitedMembers")
      : t("landing.plan.members", { count: plan.limits.members }),
    t("landing.plan.storage", { size: formatBytes(plan.limits.storageMb * 1024 * 1024) }),
  ];

  return (
    <div
      className={cn(
        "relative flex flex-col rounded-lg border bg-card p-6",
        plan.highlighted && "border-primary shadow-lg shadow-primary/10",
      )}
    >
      {plan.highlighted && <Badge className="absolute -top-2.5 left-6">{t("landing.plan.popular")}</Badge>}
      <h3 className="text-sm font-semibold">{t(`landing.plan.${tier}`)}</h3>
      <p className="mt-3 flex items-baseline gap-1">
        <span className="text-3xl font-semibold tracking-tight">${plan.monthlyPrice}</span>
        <span className="text-sm text-muted-foreground">{t("common.perMonth")}</span>
      </p>
      <ul className="mt-6 flex-1 space-y-2.5 text-sm">
        {items.map((item) => (
          <li key={item} className="flex items-center gap-2">
            <Check className="h-4 w-4 text-primary" aria-hidden />
            {item}
          </li>
        ))}
      </ul>
      <Button className="mt-8" variant={plan.highlighted ? "default" : "outline"} asChild>
        <Link href="/signup">{t("common.getStarted")}</Link>
      </Button>
    </div>
  );
}

/** Hero 下方的看板示意圖（純裝飾，不含真實資料） */
function BoardPreview() {
  const columns = [
    { name: "Todo", color: "bg-muted-foreground", cards: ["TF-12", "TF-15", "TF-18"] },
    { name: "In Progress", color: "bg-warning", cards: ["TF-9", "TF-11"] },
    { name: "Done", color: "bg-success", cards: ["TF-3", "TF-5", "TF-7"] },
  ];
  const priorities = ["bg-priority-urgent", "bg-priority-high", "bg-priority-medium", "bg-priority-low"];

  return (
    <div
      aria-hidden
      className="mt-16 w-full max-w-4xl rounded-xl border bg-card/80 p-2 shadow-2xl shadow-primary/5 backdrop-blur"
    >
      <div className="flex items-center gap-1.5 border-b px-3 pb-2 pt-1">
        <span className="h-2.5 w-2.5 rounded-full bg-border" />
        <span className="h-2.5 w-2.5 rounded-full bg-border" />
        <span className="h-2.5 w-2.5 rounded-full bg-border" />
      </div>
      <div className="grid grid-cols-3 gap-2 p-2 text-left">
        {columns.map((column) => (
          <div key={column.name} className="rounded-lg bg-muted/50 p-2">
            <div className="mb-2 flex items-center gap-2 px-1 text-xs font-medium">
              <span className={cn("h-2 w-2 rounded-full", column.color)} />
              <span className="truncate">{column.name}</span>
            </div>
            <div className="space-y-2">
              {column.cards.map((id, index) => (
                <div key={id} className="rounded-md border bg-background p-2.5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] text-muted-foreground">{id}</span>
                    <span className={cn("h-1.5 w-1.5 rounded-full", priorities[index % priorities.length])} />
                  </div>
                  <div className="mt-2 h-1.5 w-4/5 rounded bg-muted" />
                  <div className="mt-1.5 h-1.5 w-1/2 rounded bg-muted" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
