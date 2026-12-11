// =============================================================================
// ProjectDialog：建立 / 編輯專案
// - 名稱輸入時自動推導任務前綴（使用者手動改過前綴後就不再自動覆蓋）
// - 顏色從固定色盤挑選
// - 建立成功後導向新專案的看板
// =============================================================================
"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import { useCreateProject, useUpdateProject, type Project } from "@/hooks/queries/use-projects";
import { toErrorKey } from "@/lib/app-error";
import { cn } from "@/lib/utils";
import {
  PROJECT_COLORS,
  deriveProjectKey,
  projectSchema,
  type ProjectFormInput,
} from "@/lib/validations/project";

interface ProjectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 傳入時為編輯模式 */
  project?: Project;
}

const EMPTY: ProjectFormInput = { name: "", key: "", color: PROJECT_COLORS[0] as string, description: "" };

export function ProjectDialog({ open, onOpenChange, project }: ProjectDialogProps) {
  const t = useTranslations();
  const router = useRouter();
  const { workspace } = useWorkspace();
  const createProject = useCreateProject(workspace.id);
  const updateProject = useUpdateProject(workspace.id);
  const keyTouched = useRef(false);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm<ProjectFormInput>({ resolver: zodResolver(projectSchema), defaultValues: EMPTY });

  // 每次開啟時重設成目前專案（或空白）
  useEffect(() => {
    if (!open) return;
    keyTouched.current = !!project;
    reset(
      project
        ? { name: project.name, key: project.key, color: project.color, description: project.description ?? "" }
        : EMPTY,
    );
  }, [open, project, reset]);

  const color = watch("color");
  const nameField = register("name", {
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
      if (!keyTouched.current) setValue("key", deriveProjectKey(event.target.value));
    },
  });
  const keyField = register("key", {
    onChange: () => {
      keyTouched.current = true;
    },
  });

  const pending = createProject.isPending || updateProject.isPending;

  function onSubmit(values: ProjectFormInput): void {
    const input = { ...values, description: values.description || null };
    const onError = (error: unknown) => toast.error(t(toErrorKey(error)));

    if (project) {
      updateProject.mutate(
        { id: project.id, patch: input },
        {
          onSuccess: () => {
            toast.success(t("common.saved"));
            onOpenChange(false);
          },
          onError,
        },
      );
    } else {
      createProject.mutate(input, {
        onSuccess: (created) => {
          toast.success(t("projects.created", { name: created.name }));
          onOpenChange(false);
          router.push(`/w/${workspace.slug}/projects/${created.id}`);
        },
        onError,
      });
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{project ? t("projects.editTitle") : t("projects.createTitle")}</DialogTitle>
            <DialogDescription>{t("projects.dialogDescription")}</DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 sm:grid-cols-[1fr_7rem]">
            <FormField id="project-name" label={t("projects.name")} error={errors.name?.message}>
              <Input
                id="project-name"
                autoFocus
                placeholder={t("projects.namePlaceholder")}
                aria-invalid={!!errors.name}
                aria-describedby="project-name-error"
                {...nameField}
              />
            </FormField>
            <FormField id="project-key" label={t("projects.key")} error={errors.key?.message}>
              <Input
                id="project-key"
                className="font-mono uppercase"
                maxLength={6}
                aria-invalid={!!errors.key}
                aria-describedby="project-key-error"
                {...keyField}
              />
            </FormField>
          </div>

          <div className="grid gap-1.5">
            <Label>{t("projects.color")}</Label>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("projects.color")}>
              {PROJECT_COLORS.map((item) => (
                <button
                  key={item}
                  type="button"
                  role="radio"
                  aria-checked={color === item}
                  aria-label={item}
                  onClick={() => setValue("color", item, { shouldDirty: true })}
                  className={cn(
                    "flex h-7 w-7 items-center justify-center rounded-full ring-offset-2 ring-offset-background transition-transform hover:scale-110",
                    color === item && "ring-2 ring-ring",
                  )}
                  style={{ backgroundColor: item }}
                >
                  {color === item && <Check className="h-3.5 w-3.5 text-white" />}
                </button>
              ))}
            </div>
          </div>

          <FormField id="project-description" label={t("projects.description")} error={errors.description?.message}>
            <Textarea
              id="project-description"
              rows={3}
              placeholder={t("projects.descriptionPlaceholder")}
              {...register("description")}
            />
          </FormField>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" loading={pending}>
              {project ? t("common.save") : t("projects.create")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
