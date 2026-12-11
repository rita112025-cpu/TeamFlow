// =============================================================================
// GeneralSettingsForm：Workspace 名稱、網址、Logo
// - Admin 以上可編輯；Member / Viewer 看到唯讀狀態與說明
// - 改網址後導向新網址的設定頁
// =============================================================================
"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ImageUp, Lock, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { FormField } from "@/components/shared/form-field";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { WorkspaceLogo } from "@/components/workspace/workspace-logo";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import { assertAffected, throwIfError, toErrorKey } from "@/lib/app-error";
import { removePublicImage, uploadPublicImage, validateImage } from "@/lib/storage";
import { createClient } from "@/lib/supabase/client";
import { createWorkspaceSchema, type CreateWorkspaceInput } from "@/lib/validations/workspace";

/** 與 workspace-logos bucket 的 allowed_mime_types 一致（見 migration 000004） */
const LOGO_MIME_TYPES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];

export function GeneralSettingsForm() {
  const t = useTranslations();
  const router = useRouter();
  const { workspace, can } = useWorkspace();
  const canEdit = can("manageWorkspace");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [logoBusy, setLogoBusy] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<CreateWorkspaceInput>({
    resolver: zodResolver(createWorkspaceSchema),
    defaultValues: { name: workspace.name, slug: workspace.slug },
  });

  // 伺服器資料更新後（router.refresh）同步表單初始值
  useEffect(() => {
    reset({ name: workspace.name, slug: workspace.slug });
  }, [workspace.name, workspace.slug, reset]);

  async function onSubmit(values: CreateWorkspaceInput): Promise<void> {
    try {
      const { data, error } = await createClient()
        .from("workspaces")
        .update({ name: values.name, slug: values.slug })
        .eq("id", workspace.id)
        .select("slug");
      throwIfError(error, "errors.slugTaken");
      assertAffected(data);
    } catch (error) {
      const key = toErrorKey(error);
      if (key === "errors.slugTaken") setError("slug", { message: key });
      else toast.error(t(key));
      return;
    }

    toast.success(t("common.saved"));
    if (values.slug !== workspace.slug) {
      router.replace(`/w/${values.slug}/settings`);
    }
    router.refresh();
  }

  /** 更新 logo_url；成功後刪除舊檔 */
  async function saveLogo(nextUrl: string | null): Promise<void> {
    const { data, error } = await createClient()
      .from("workspaces")
      .update({ logo_url: nextUrl })
      .eq("id", workspace.id)
      .select("id");
    throwIfError(error);
    assertAffected(data);
    await removePublicImage("workspace-logos", workspace.logo_url);
  }

  async function handleLogoChange(event: React.ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setLogoBusy(true);
    try {
      validateImage(file, LOGO_MIME_TYPES);
      const url = await uploadPublicImage("workspace-logos", workspace.id, file);
      await saveLogo(url);
      toast.success(t("settings.logoUpdated"));
      router.refresh();
    } catch (error) {
      toast.error(t(toErrorKey(error)));
    } finally {
      setLogoBusy(false);
    }
  }

  async function handleLogoRemove(): Promise<void> {
    setLogoBusy(true);
    try {
      await saveLogo(null);
      toast.success(t("settings.logoRemoved"));
      router.refresh();
    } catch (error) {
      toast.error(t(toErrorKey(error)));
    } finally {
      setLogoBusy(false);
    }
  }

  return (
    <Card>
      <form onSubmit={handleSubmit(onSubmit)} noValidate>
        <CardHeader>
          <CardTitle>{t("settings.generalTitle")}</CardTitle>
          <CardDescription>{t("settings.generalDescription")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {!canEdit && (
            <Alert>
              <Lock />
              <p>{t("settings.readOnlyNotice")}</p>
            </Alert>
          )}

          {/* Logo */}
          <div className="flex items-center gap-4">
            <WorkspaceLogo name={workspace.name} logoUrl={workspace.logo_url} className="h-14 w-14 rounded-lg text-lg" />
            {canEdit && (
              <div className="flex flex-wrap gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={LOGO_MIME_TYPES.join(",")}
                  className="hidden"
                  onChange={handleLogoChange}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  loading={logoBusy}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {!logoBusy && <ImageUp />}
                  {t("settings.uploadLogo")}
                </Button>
                {workspace.logo_url && (
                  <Button type="button" variant="ghost" size="sm" disabled={logoBusy} onClick={handleLogoRemove}>
                    <Trash2 />
                    {t("settings.removeLogo")}
                  </Button>
                )}
                <p className="w-full text-xs text-muted-foreground">{t("settings.logoHint")}</p>
              </div>
            )}
          </div>

          <FormField id="ws-name" label={t("onboarding.workspaceName")} error={errors.name?.message}>
            <Input
              id="ws-name"
              disabled={!canEdit}
              aria-invalid={!!errors.name}
              aria-describedby="ws-name-error"
              {...register("name")}
            />
          </FormField>

          <FormField
            id="ws-slug"
            label={t("onboarding.workspaceUrl")}
            error={errors.slug?.message}
            hint={canEdit ? t("settings.slugChangeHint") : undefined}
          >
            <div className="flex rounded-md shadow-sm">
              <span className="inline-flex items-center rounded-l-md border border-r-0 border-input bg-muted px-3 font-mono text-xs text-muted-foreground">
                /w/
              </span>
              <Input
                id="ws-slug"
                className="rounded-l-none font-mono"
                disabled={!canEdit}
                autoCapitalize="off"
                spellCheck={false}
                aria-invalid={!!errors.slug}
                aria-describedby="ws-slug-error"
                {...register("slug", { setValueAs: (value: string) => value.trim().toLowerCase() })}
              />
            </div>
          </FormField>
        </CardContent>
        {canEdit && (
          <CardFooter className="justify-end">
            <Button type="submit" loading={isSubmitting} disabled={!isDirty}>
              {t("common.save")}
            </Button>
          </CardFooter>
        )}
      </form>
    </Card>
  );
}
