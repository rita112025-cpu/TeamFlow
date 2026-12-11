// =============================================================================
// Supabase Storage 工具（瀏覽器端）
// -----------------------------------------------------------------------------
// 公開 bucket（avatars、workspace-logos）的檔案以 public URL 存在資料表，
// 換圖時用 URL 反推出路徑，把舊檔刪掉，避免 Storage 堆積孤兒檔案。
// 上傳路徑第一層必須是 user_id / workspace_id，Storage RLS 依此判斷權限。
// =============================================================================
import { AppError } from "@/lib/app-error";
import { createClient } from "@/lib/supabase/client";

export const IMAGE_MAX_BYTES = 2 * 1024 * 1024;
export const IMAGE_MIME_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];

type PublicBucket = "avatars" | "workspace-logos";

/** 檢查圖片格式與大小（與 bucket 設定一致），不符合時拋出 AppError */
export function validateImage(file: File, allowed: string[] = IMAGE_MIME_TYPES): void {
  if (!allowed.includes(file.type)) throw new AppError("errors.imageType");
  if (file.size > IMAGE_MAX_BYTES) throw new AppError("errors.imageTooLarge");
}

/**
 * 上傳圖片到公開 bucket，回傳 public URL。
 * 檔名加時間戳：瀏覽器與 CDN 會快取舊圖，換新檔名才能立即看到新圖。
 */
export async function uploadPublicImage(bucket: PublicBucket, folder: string, file: File): Promise<string> {
  const supabase = createClient();
  const extension = file.name.split(".").pop()?.toLowerCase() || "png";
  const path = `${folder}/${Date.now()}.${extension}`;

  const { error } = await supabase.storage.from(bucket).upload(path, file, {
    cacheControl: "31536000",
    contentType: file.type,
    upsert: false,
  });
  if (error) {
    console.error("上傳失敗", error.message);
    throw new AppError("errors.uploadFailed");
  }

  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

/** 由 public URL 刪除檔案；非本 bucket 的網址（例如 Google 頭貼）直接略過 */
export async function removePublicImage(bucket: PublicBucket, publicUrl: string | null): Promise<void> {
  if (!publicUrl) return;
  const marker = `/storage/v1/object/public/${bucket}/`;
  const index = publicUrl.indexOf(marker);
  if (index === -1) return;

  const path = decodeURIComponent(publicUrl.slice(index + marker.length));
  const { error } = await createClient().storage.from(bucket).remove([path]);
  // 刪舊檔失敗不影響主流程，只記錄
  if (error) console.error("刪除舊檔失敗", error.message);
}
