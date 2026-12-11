// =============================================================================
// ResetPasswordForm：輸入兩次新密碼，成功後提示並進入 App
// =============================================================================
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { updatePassword } from "@/app/(auth)/actions";
import { AuthHeading } from "@/components/auth/auth-heading";
import { FormField } from "@/components/shared/form-field";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DEFAULT_AFTER_LOGIN } from "@/lib/redirect";
import { resetPasswordSchema, type ResetPasswordInput } from "@/lib/validations/auth";

export function ResetPasswordForm({ email }: { email: string }) {
  const t = useTranslations();
  const router = useRouter();
  const [formError, setFormError] = useState<string>();
  // 更新成功、正在導向中
  const [done, setDone] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { password: "", confirmPassword: "" },
  });

  async function onSubmit(values: ResetPasswordInput): Promise<void> {
    setFormError(undefined);
    const result = await updatePassword(values);
    if (!result.ok) {
      setFormError(result.error);
      return;
    }
    setDone(true);
    toast.success(t("auth.passwordUpdated"));
    router.replace(DEFAULT_AFTER_LOGIN);
  }

  return (
    <>
      <AuthHeading title={t("auth.resetTitle")} subtitle={t("auth.resetSubtitle", { email })} />

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {formError && (
          <Alert variant="destructive">
            <AlertCircle />
            <p>{t(formError)}</p>
          </Alert>
        )}

        {/* 讓密碼管理器知道這組新密碼屬於哪個帳號 */}
        <input type="email" autoComplete="username" value={email} readOnly hidden />

        <FormField
          id="password"
          label={t("auth.newPassword")}
          error={errors.password?.message}
          hint={t("auth.passwordHint")}
        >
          <Input
            id="password"
            type="password"
            autoComplete="new-password"
            aria-invalid={!!errors.password}
            aria-describedby="password-error"
            {...register("password")}
          />
        </FormField>

        <FormField id="confirmPassword" label={t("auth.confirmPassword")} error={errors.confirmPassword?.message}>
          <Input
            id="confirmPassword"
            type="password"
            autoComplete="new-password"
            aria-invalid={!!errors.confirmPassword}
            aria-describedby="confirmPassword-error"
            {...register("confirmPassword")}
          />
        </FormField>

        {/* 成功後導向期間維持 disabled，避免重複送出 */}
        <Button type="submit" className="w-full" loading={isSubmitting || done}>
          {t("auth.updatePassword")}
        </Button>
      </form>
    </>
  );
}
