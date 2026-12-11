// =============================================================================
// Next.js 設定
// - next-intl plugin：載入 src/i18n/request.ts，讓 Server Component 可讀取翻譯
// - images.remotePatterns：允許 next/image 載入 Supabase Storage 與 Google 頭貼
// =============================================================================
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

// 從 Supabase URL 取出 hostname（本機開發是 127.0.0.1，正式是 xxx.supabase.co）
const supabaseHost = process.env.NEXT_PUBLIC_SUPABASE_URL
  ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname
  : "*.supabase.co";

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: {
    remotePatterns: [
      { protocol: "https", hostname: supabaseHost, pathname: "/storage/v1/object/public/**" },
      { protocol: "http", hostname: "127.0.0.1", pathname: "/storage/v1/object/public/**" },
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
    ],
  },
  experimental: {
    // Server Action 上傳附件的大小上限（與 attachments bucket 50MB 一致）
    serverActions: { bodySizeLimit: "50mb" },
  },
};

export default withNextIntl(nextConfig);
