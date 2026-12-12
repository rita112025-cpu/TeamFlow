// =============================================================================
// /w/[slug]/docs/[docId] 單篇文件
// 資料由 client 端查詢（受 RLS 保護），這裡只驗證網址格式，避免無意義的查詢。
// =============================================================================
import { notFound } from "next/navigation";

import { DocView } from "@/components/docs/doc-view";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function DocPage({ params }: { params: { docId: string } }) {
  if (!UUID_PATTERN.test(params.docId)) notFound();
  return <DocView docId={params.docId} />;
}
