// =============================================================================
// Auth 表單驗證規則（前端 react-hook-form 與後端 Server Action 共用）
// 錯誤訊息是 i18n key，前端以 t(message) 顯示
// =============================================================================
import { z } from "zod";

const email = z.string().trim().toLowerCase().email("validation.emailInvalid");

// Supabase 密碼上限為 72 bytes（bcrypt 限制）
const newPassword = z.string().min(8, "validation.passwordMin").max(72, "validation.passwordMax");

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "validation.passwordRequired"),
});

export const signupSchema = z.object({
  fullName: z.string().trim().min(1, "validation.nameRequired").max(80, "validation.nameTooLong"),
  email,
  password: newPassword,
});

export const forgotPasswordSchema = z.object({ email });

export const resetPasswordSchema = z
  .object({
    password: newPassword,
    confirmPassword: z.string(),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: "validation.passwordMismatch",
    path: ["confirmPassword"],
  });

export type LoginInput = z.infer<typeof loginSchema>;
export type SignupInput = z.infer<typeof signupSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
