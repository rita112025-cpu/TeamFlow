// =============================================================================
// Workspace 表單驗證規則（與資料庫 check constraint 一致）
// =============================================================================
import { z } from "zod";

/** 與 workspaces.slug 的 check constraint 相同：小寫英數與連字號，3–48 字，頭尾不可是連字號 */
export const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$/;

export const createWorkspaceSchema = z.object({
  name: z.string().trim().min(1, "validation.workspaceNameRequired").max(80, "validation.nameTooLong"),
  slug: z.string().trim().regex(SLUG_PATTERN, "validation.slugInvalid"),
});

export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;
