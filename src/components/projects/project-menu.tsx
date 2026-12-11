// =============================================================================
// ProjectMenu：專案的「…」選單（Admin 以上才會顯示）
// 編輯、封存 / 取消封存、刪除（刪除需二次確認）
// 專案列表卡片與專案頁標題列共用
// =============================================================================
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import { useDeleteProject, useUpdateProject, type Project } from "@/hooks/queries/use-projects";
import { toErrorKey } from "@/lib/app-error";

import { ProjectDialog } from "./project-dialog";

interface ProjectMenuProps {
  project: Project;
  /** 刪除後導回專案列表（在專案頁內使用時） */
  redirectOnDelete?: boolean;
}

export function ProjectMenu({ project, redirectOnDelete = false }: ProjectMenuProps) {
  const t = useTranslations();
  const router = useRouter();
  const { workspace, can } = useWorkspace();
  const updateProject = useUpdateProject(workspace.id);
  const deleteProject = useDeleteProject(workspace.id);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  if (!can("manageProjects")) return null;

  const archived = project.status === "archived";

  function toggleArchive(): void {
    updateProject.mutate(
      { id: project.id, patch: { status: archived ? "active" : "archived" } },
      {
        onSuccess: () => toast.success(archived ? t("projects.restored") : t("projects.archived")),
        onError: (error) => toast.error(t(toErrorKey(error))),
      },
    );
  }

  function handleDelete(): void {
    deleteProject.mutate(project.id, {
      onSuccess: () => {
        toast.success(t("projects.deleted", { name: project.name }));
        setDeleteOpen(false);
        if (redirectOnDelete) router.replace(`/w/${workspace.slug}/projects`);
      },
      onError: (error) => toast.error(t(toErrorKey(error))),
    });
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("projects.actions")}
            onClick={(event) => event.stopPropagation()}
          >
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" onClick={(event) => event.stopPropagation()}>
          <DropdownMenuItem onSelect={() => setEditOpen(true)}>
            <Pencil />
            {t("projects.edit")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={toggleArchive} disabled={updateProject.isPending}>
            {archived ? <ArchiveRestore /> : <Archive />}
            {archived ? t("projects.restore") : t("projects.archive")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem destructive onSelect={() => setDeleteOpen(true)}>
            <Trash2 />
            {t("projects.delete")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <ProjectDialog open={editOpen} onOpenChange={setEditOpen} project={project} />

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("projects.deleteConfirmTitle", { name: project.name })}</AlertDialogTitle>
            <AlertDialogDescription>{t("projects.deleteConfirmDescription")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteProject.isPending}>{t("common.cancel")}</AlertDialogCancel>
            <Button variant="destructive" loading={deleteProject.isPending} onClick={handleDelete}>
              {t("projects.delete")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
