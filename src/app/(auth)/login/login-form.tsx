// =============================================================================
// LoginForm：Google 登入 + Email / 密碼登入
// - 信箱尚未驗證時，錯誤訊息下方提供「重寄驗證信」
// - 成功時 Server Action 直接 redirect，這裡不需處理成功分支
// =============================================================================
"use client";

import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { resendConfirmation, signInWithPassword } from "@/app/(auth)/actions";
import { AuthHeading, OrDivider } from "@/components/auth/auth-heading";
import { GoogleButton } from "@/components/auth/google-button";
import { FormField } from "@/components/shared/form-field";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { loginSchema, type LoginInput } from "@/lib/validations/auth";

interface LoginFormProps {
  next?: string;
  /** 從網址帶來的錯誤 i18n key */
  urlError?: string;
}

export function LoginForm({ next, urlError }: LoginFormProps) {
  const t = useTranslations();
  const [formError, setFormError] = useState<string | undefined>(urlError);
  const [resending, setResending] = useState(false);

  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  async function onSubmit(values: LoginInput): Promise<void> {
    setFormError(undefined);
    const result = await signInWithPassword(values, next);
    if (!result.ok) setFormError(result.error);
  }

  async function handleResend(): Promise<void> {
    setResending(true);
    const result = await resendConfirmation(getValues("email"), next);
    setResending(false);
    if (result.ok) toast.success(t("auth.resendSent"));
    else toast.error(t(result.error));
  }

  // 註冊連結保留 next，讓從邀請頁來的人註冊後也能回到邀請頁
  const signupHref = next ? `/signup?next=${encodeURIComponent(next)}` : "/signup";

  return (
    <>
      <AuthHeading title={t("auth.loginTitle")} subtitle={t("auth.loginSubtitle")} />

      <GoogleButton next={next} />
      <OrDivider label={t("auth.or")} />

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {formError && (
          <Alert variant="destructive">
            <AlertCircle />
            <div className="space-y-2">
              <p>{t(formError)}</p>
              {formError === "errors.emailNotConfirmed" && (
                <Button type="button" variant="outline" size="sm" loading={resending} onClick={handleResend}>
                  {t("auth.resendEmail")}
                </Button>
              )}
            </div>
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

        <FormField
          id="password"
          label={t("auth.password")}
          error={errors.password?.message}
          labelAction={
            <Link
              href="/forgot-password"
              className="rounded-sm text-xs text-muted-foreground transition-colors hover:text-foreground"
            >
              {t("auth.forgotPassword")}
            </Link>
          }
        >
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            aria-invalid={!!errors.password}
            aria-describedby="password-error"
            {...register("password")}
          />
        </FormField>

        <Button type="submit" className="w-full" loading={isSubmitting}>
          {t("auth.loginButton")}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-muted-foreground">
        {t("auth.noAccount")}{" "}
        <Link href={signupHref} className="font-medium text-foreground underline-offset-4 hover:underline">
          {t("auth.signupLink")}
        </Link>
      </p>
    </>
  );
}
