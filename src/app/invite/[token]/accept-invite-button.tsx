// =============================================================================
// AcceptInviteButton：接受邀請按鈕；失敗時在按鈕上方顯示原因（例如已過期、人數已滿）
// =============================================================================
"use client";

import { useState, useTransition } from "react";
import { AlertCircle } from "lucide-react";
import { useTranslations } from "next-intl";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

import { acceptInvitation } from "./actions";

export function AcceptInviteButton({ token, disabled }: { token: string; disabled?: boolean }) {
  const t = useTranslations();
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();

  function handleAccept(): void {
    setError(undefined);
    startTransition(async () => {
      const result = await acceptInvitation(token);
      // 成功時 action 會 redirect，只需處理失敗
      if (!result.ok) setError(result.error);
    });
  }

  return (
    <div className="space-y-3">
      {error && (
        <Alert variant="destructive" className="text-left">
          <AlertCircle />
          <p>{t(error)}</p>
        </Alert>
      )}
      <Button className="w-full" onClick={handleAccept} loading={isPending} disabled={disabled}>
        {t("invite.accept")}
      </Button>
    </div>
  );
}
