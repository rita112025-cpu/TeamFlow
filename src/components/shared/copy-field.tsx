// =============================================================================
// CopyField：唯讀文字框 + 複製按鈕（邀請連結使用）
// CopyButton：單獨的複製圖示按鈕
// =============================================================================
"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** 複製到剪貼簿；瀏覽器不允許時（非 HTTPS 等）回傳 false */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function useCopy() {
  const t = useTranslations("common");
  const [copied, setCopied] = useState(false);

  async function copy(text: string): Promise<void> {
    if (await copyText(text)) {
      setCopied(true);
      toast.success(t("copied"));
      setTimeout(() => setCopied(false), 2000);
    } else {
      toast.error(t("copyFailed"));
    }
  }

  return { copied, copy };
}

export function CopyButton({ value, label }: { value: string; label?: string }) {
  const t = useTranslations("common");
  const { copied, copy } = useCopy();

  return (
    <Button variant="ghost" size="icon" onClick={() => copy(value)} aria-label={label ?? t("copy")}>
      {copied ? <Check className="text-success" /> : <Copy />}
    </Button>
  );
}

export function CopyField({ value, label }: { value: string; label: string }) {
  const t = useTranslations("common");
  const { copied, copy } = useCopy();

  return (
    <div className="flex gap-2">
      <Input
        value={value}
        readOnly
        aria-label={label}
        className="font-mono text-xs"
        onFocus={(event) => event.currentTarget.select()}
      />
      <Button variant="outline" onClick={() => copy(value)} className="shrink-0">
        {copied ? <Check className="text-success" /> : <Copy />}
        {t("copy")}
      </Button>
    </div>
  );
}
