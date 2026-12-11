// =============================================================================
// CheckEmail：「請到信箱收信」畫面（註冊完成、寄出重設密碼信後顯示）
// 可選擇提供 onResend，附 60 秒冷卻，避免觸發 Supabase 寄信頻率限制
// =============================================================================
"use client";

import { useEffect, useState } from "react";
import { MailCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/action-result";

const RESEND_COOLDOWN_SECONDS = 60;

interface CheckEmailProps {
  title: string;
  description: string;
  onResend?: () => Promise<ActionResult>;
  children?: React.ReactNode;
}

export function CheckEmail({ title, description, onResend, children }: CheckEmailProps) {
  const t = useTranslations();
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_SECONDS);
  const [sending, setSending] = useState(false);

  // 每秒倒數一次
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function handleResend(): Promise<void> {
    if (!onResend) return;
    setSending(true);
    const result = await onResend();
    setSending(false);
    if (!result.ok) {
      toast.error(t(result.error));
      return;
    }
    toast.success(t("auth.resendSent"));
    setCooldown(RESEND_COOLDOWN_SECONDS);
  }

  return (
    <div className="text-center">
      <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
        <MailCheck className="h-6 w-6 text-primary" aria-hidden />
      </div>
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{description}</p>
      {onResend && (
        <Button
          variant="outline"
          className="mt-6 w-full"
          onClick={handleResend}
          loading={sending}
          disabled={cooldown > 0}
        >
          {cooldown > 0 ? t("auth.resendIn", { seconds: cooldown }) : t("auth.resendEmail")}
        </Button>
      )}
      {children}
    </div>
  );
}
