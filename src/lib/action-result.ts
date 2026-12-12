// =============================================================================
// Server Action 統一回傳格式與錯誤代碼對照
// -----------------------------------------------------------------------------
// 所有 Server Action 都回傳 ActionResult，失敗時 error 是 i18n key（例如
// "errors.invalidCredentials"），前端直接用 t(result.error) 顯示中英文訊息。
// =============================================================================
import type { AuthError } from "@supabase/supabase-js";

export type ActionResult<T = void> = { ok: true; data: T } | { ok: false; error: string };

/** 成功（無回傳資料） */
export function ok(): ActionResult<void>;
/** 成功（帶回傳資料） */
export function ok<T>(data: T): ActionResult<T>;
export function ok<T>(data?: T): ActionResult<T | undefined> {
  return { ok: true, data };
}

/** 失敗，error 為 i18n key */
export function fail(error: string): { ok: false; error: string } {
  return { ok: false, error };
}

/** Supabase Auth 錯誤代碼 → i18n key */
const AUTH_ERROR_MAP: Record<string, string> = {
  invalid_credentials: "errors.invalidCredentials",
  email_not_confirmed: "errors.emailNotConfirmed",
  weak_password: "errors.weakPassword",
  same_password: "errors.samePassword",
  over_email_send_rate_limit: "errors.rateLimited",
  over_request_rate_limit: "errors.rateLimited",
  user_banned: "errors.accountDisabled",
  email_address_invalid: "validation.emailInvalid",
  signup_disabled: "errors.signupDisabled",
  otp_expired: "errors.linkExpired",
};

export function mapAuthError(error: AuthError): string {
  return (error.code && AUTH_ERROR_MAP[error.code]) || "errors.unknown";
}

/**
 * 資料庫函式 / trigger 拋出的錯誤（格式「分類:代碼」，見 migration 000002）→ i18n key
 */
const DB_ERROR_MAP: Record<string, string> = {
  "plan_limit:projects": "errors.planLimitProjects",
  "plan_limit:members": "errors.planLimitMembers",
  "plan_limit:storage": "errors.planLimitStorage",
  "invitation:not_found": "errors.invitationNotFound",
  "invitation:expired": "errors.invitationExpired",
  "invitation:revoked": "errors.invitationRevoked",
  "invitation:used": "errors.invitationUsed",
  "invitation:email_mismatch": "errors.invitationEmailMismatch",
  "invitation:already_member": "errors.invitationAlreadyMember",
  "member:not_found": "errors.memberNotFound",
  "billing:active_subscription": "errors.activeSubscription",
  "attachment:file_missing": "errors.uploadFailed",
  "attachment:invalid_path": "errors.uploadFailed",
  "task:reparent_forbidden": "errors.reparentForbidden",
  "doc:cycle": "errors.docCycle",
  "task:delete_has_foreign_subtasks": "errors.deleteHasForeignSubtasks",
  "auth:required": "errors.authRequired",
  "auth:disabled": "errors.accountDisabled",
  "auth:email_not_confirmed": "errors.emailNotConfirmed",
  "permission:denied": "errors.permissionDenied",
};

/** Postgres unique violation 的 SQLSTATE */
export const PG_UNIQUE_VIOLATION = "23505";
/** RLS 拒絕（insufficient_privilege）的 SQLSTATE */
export const PG_INSUFFICIENT_PRIVILEGE = "42501";

export function mapDbError(error: { message: string; code?: string } | null | undefined): string {
  if (!error) return "errors.unknown";
  if (DB_ERROR_MAP[error.message]) return DB_ERROR_MAP[error.message] as string;
  if (error.code === PG_INSUFFICIENT_PRIVILEGE) return "errors.permissionDenied";
  return "errors.unknown";
}
