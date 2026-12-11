// =============================================================================
// FormField：表單欄位外框（標籤 + 輸入元件 + 錯誤訊息）
// - error 傳入 i18n key，這裡負責翻譯
// - 輸入元件請自行加上 aria-invalid 與 aria-describedby={`${id}-error`}
// =============================================================================
"use client";

import { useTranslations } from "next-intl";

import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

interface FormFieldProps {
  id: string;
  label: string;
  /** 驗證錯誤的 i18n key */
  error?: string;
  /** 標籤右側的附加內容，例如「忘記密碼？」連結 */
  labelAction?: React.ReactNode;
  /** 欄位下方的說明文字（沒有錯誤時顯示） */
  hint?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

export function FormField({ id, label, error, labelAction, hint, className, children }: FormFieldProps) {
  const t = useTranslations();

  return (
    <div className={cn("grid gap-1.5", className)}>
      <div className="flex items-center justify-between">
        <Label htmlFor={id}>{label}</Label>
        {labelAction}
      </div>
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {t(error)}
        </p>
      ) : (
        hint && <p className="text-xs text-muted-foreground">{hint}</p>
      )}
    </div>
  );
}
