// =============================================================================
// ForgotPasswordForm：寄送重設密碼信
// 不論信箱是否存在都顯示「已寄出」，避免被拿來探測哪些信箱有註冊
// =============================================================================
"use client";

import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";

import { requestPasswordReset } from "@/app/(auth)/actions";
import { AuthHeading } from "@/components/auth/auth-heading";
import { CheckEmail } from "@/components/auth/check-email";
import { FormField } from "@/components/shared/form-field";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { forgotPasswordSchema, type ForgotPasswordInput } from "@/lib/validations/auth";

export function ForgotPasswordForm() {
  const t = useTranslations();
  const [formError, setFormError] = useState<string>();
  const [sentTo, setSentTo] = useState<string>();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });

  async function onSubmit(values: ForgotPasswordInput): Promise<void> {
    setFormError(undefined);
    const result = await requestPasswordReset(values);
    if (!result.ok) {
      setFormError(result.error);
      return;
    }
    setSentTo(values.email);
  }

  if (sentTo) {
    return (
      <CheckEmail
        title={t("auth.resetSentTitle")}
        description={t("auth.resetSentDesc", { email: sentTo })}
        onResend={() => requestPasswordReset({ email: sentTo })}
      >
        <Button variant="link" asChild className="mt-2">
          <Link href="/login">{t("auth.backToLogin")}</Link>
        </Button>
      </CheckEmail>
    );
  }

  return (
    <>
      <AuthHeading title={t("auth.forgotTitle")} subtitle={t("auth.forgotSubtitle")} />

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {formError && (
          <Alert variant="destructive">
            <AlertCircle />
            <p>{t(formError)}</p>
          </Alert>
        )}

        <FormField id="email" label={t("auth.email")} error={errors.email?.message}>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            placeholder={t("auth.emailPlaceholder")}
            aria-invalid={!!errors.email}
            aria-describedby="email-error"
            {...register("email")}
          />
        </FormField>

        <Button type="submit" className="w-full" loading={isSubmitting}>
          {t("auth.sendResetLink")}
        </Button>
      </form>

      <Button variant="ghost" asChild className="mt-4 w-full">
        <Link href="/login">
          <ArrowLeft />
          {t("auth.backToLogin")}
        </Link>
      </Button>
    </>
  );
}
