// =============================================================================
// SignupForm：Google 註冊 + Email 註冊
// 送出成功後切換成「請到信箱收信」畫面，可重寄驗證信
// =============================================================================
"use client";

import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle } from "lucide-react";
import { useTranslations } from "next-intl";

import { resendConfirmation, signUpWithPassword } from "@/app/(auth)/actions";
import { AuthHeading, OrDivider } from "@/components/auth/auth-heading";
import { CheckEmail } from "@/components/auth/check-email";
import { GoogleButton } from "@/components/auth/google-button";
import { FormField } from "@/components/shared/form-field";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { signupSchema, type SignupInput } from "@/lib/validations/auth";

export function SignupForm({ next }: { next?: string }) {
  const t = useTranslations();
  const [formError, setFormError] = useState<string>();
  // 已寄出驗證信的信箱；有值時顯示收信畫面
  const [sentTo, setSentTo] = useState<string>();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignupInput>({
    resolver: zodResolver(signupSchema),
    defaultValues: { fullName: "", email: "", password: "" },
  });

  async function onSubmit(values: SignupInput): Promise<void> {
    setFormError(undefined);
    const result = await signUpWithPassword(values, next);
    if (!result.ok) {
      setFormError(result.error);
      return;
    }
    setSentTo(values.email);
  }

  const loginHref = next ? `/login?next=${encodeURIComponent(next)}` : "/login";

  if (sentTo) {
    return (
      <CheckEmail
        title={t("auth.checkEmailTitle")}
        description={t("auth.checkEmailDesc", { email: sentTo })}
        onResend={() => resendConfirmation(sentTo, next)}
      >
        <Button variant="link" asChild className="mt-2">
          <Link href={loginHref}>{t("auth.backToLogin")}</Link>
        </Button>
      </CheckEmail>
    );
  }

  return (
    <>
      <AuthHeading title={t("auth.signupTitle")} subtitle={t("auth.signupSubtitle")} />

      <GoogleButton next={next} />
      <OrDivider label={t("auth.or")} />

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {formError && (
          <Alert variant="destructive">
            <AlertCircle />
            <p>{t(formError)}</p>
          </Alert>
        )}

        <FormField id="fullName" label={t("auth.fullName")} error={errors.fullName?.message}>
          <Input
            id="fullName"
            autoComplete="name"
            placeholder={t("auth.fullNamePlaceholder")}
            aria-invalid={!!errors.fullName}
            aria-describedby="fullName-error"
            {...register("fullName")}
          />
        </FormField>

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

        <Button type="submit" className="w-full" loading={isSubmitting}>
          {t("auth.signupButton")}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-muted-foreground">
        {t("auth.hasAccount")}{" "}
        <Link href={loginHref} className="font-medium text-foreground underline-offset-4 hover:underline">
          {t("auth.loginLink")}
        </Link>
      </p>
    </>
  );
}
