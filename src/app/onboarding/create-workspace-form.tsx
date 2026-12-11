// =============================================================================
// CreateWorkspaceForm：建立 workspace
// - 輸入名稱時自動產生網址代稱（slug）；使用者手動改過 slug 後就不再自動同步
// - slug 已被使用時錯誤顯示在 slug 欄位
// =============================================================================
"use client";

import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle } from "lucide-react";
import { useTranslations } from "next-intl";

import { FormField } from "@/components/shared/form-field";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { slugify } from "@/lib/utils";
import { createWorkspaceSchema, type CreateWorkspaceInput } from "@/lib/validations/workspace";

import { createWorkspace } from "./actions";

interface CreateWorkspaceFormProps {
  defaultName: string;
  defaultSlug: string;
  /** 名稱無法轉成英數時使用的 slug（由伺服器產生，避免 SSR 與瀏覽器亂數不一致） */
  fallbackSlug: string;
}

export function CreateWorkspaceForm({ defaultName, defaultSlug, fallbackSlug }: CreateWorkspaceFormProps) {
  const t = useTranslations();
  const [formError, setFormError] = useState<string>();
  const slugEditedRef = useRef(false);

  const {
    register,
    handleSubmit,
    setValue,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<CreateWorkspaceInput>({
    resolver: zodResolver(createWorkspaceSchema),
    defaultValues: { name: defaultName, slug: defaultSlug },
  });

  async function onSubmit(values: CreateWorkspaceInput): Promise<void> {
    setFormError(undefined);
    const result = await createWorkspace(values);
    if (result.ok) return;
    if (result.error === "errors.slugTaken") {
      setError("slug", { message: result.error });
      return;
    }
    setFormError(result.error);
  }

  const nameField = register("name", {
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
      if (slugEditedRef.current) return;
      const next = slugify(event.target.value);
      setValue("slug", next.length >= 3 ? next : fallbackSlug, { shouldValidate: !!errors.slug });
    },
  });

  const slugField = register("slug", {
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
      slugEditedRef.current = true;
      // 即時把大寫轉小寫、空白轉連字號，減少驗證錯誤
      setValue("slug", event.target.value.toLowerCase().replace(/\s+/g, "-"));
    },
  });

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4" noValidate>
      {formError && (
        <Alert variant="destructive">
          <AlertCircle />
          <p>{t(formError)}</p>
        </Alert>
      )}

      <FormField id="name" label={t("onboarding.workspaceName")} error={errors.name?.message}>
        <Input
          id="name"
          autoFocus
          placeholder={t("onboarding.workspaceNamePlaceholder")}
          aria-invalid={!!errors.name}
          aria-describedby="name-error"
          {...nameField}
        />
      </FormField>

      <FormField
        id="slug"
        label={t("onboarding.workspaceUrl")}
        error={errors.slug?.message}
        hint={t("onboarding.slugHint")}
      >
        <div className="flex rounded-md shadow-sm">
          <span className="inline-flex items-center rounded-l-md border border-r-0 border-input bg-muted px-3 font-mono text-xs text-muted-foreground">
            /w/
          </span>
          <Input
            id="slug"
            className="rounded-l-none font-mono"
            autoCapitalize="off"
            spellCheck={false}
            aria-invalid={!!errors.slug}
            aria-describedby="slug-error"
            {...slugField}
          />
        </div>
      </FormField>

      <Button type="submit" className="w-full" loading={isSubmitting}>
        {t("onboarding.create")}
      </Button>
    </form>
  );
}
