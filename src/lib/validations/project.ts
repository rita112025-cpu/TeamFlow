// =============================================================================
// 專案表單驗證（與 DB check constraint 一致）
// =============================================================================
import { z } from "zod";

export const PROJECT_COLORS = [
  "#6366f1",
  "#8b5cf6",
  "#ec4899",
  "#ef4444",
  "#f97316",
  "#eab308",
  "#22c55e",
  "#14b8a6",
  "#0ea5e9",
  "#64748b",
];

export const projectSchema = z.object({
  name: z.string().trim().min(1, "validation.required").max(100, "validation.projectNameTooLong"),
  key: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z][A-Z0-9]{0,5}$/, "validation.projectKeyInvalid"),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  description: z.string().trim().max(2000, "validation.descriptionTooLong"),
});

export type ProjectFormInput = z.infer<typeof projectSchema>;

/** 由專案名稱推導任務編號前綴：取英文字母大寫前 3 碼，沒有英文時用 TF */
export function deriveProjectKey(name: string): string {
  const letters = name
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9]/g, "")
    .toUpperCase();
  const key = letters.replace(/^[0-9]+/, "").slice(0, 3);
  return key || "TF";
}
