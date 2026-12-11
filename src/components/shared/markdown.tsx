// =============================================================================
// Markdown：把使用者輸入的 Markdown 安全地渲染成 HTML
// -----------------------------------------------------------------------------
// - react-markdown 預設不渲染原始 HTML（避免 XSS），這裡不開啟 rehype-raw
// - remark-gfm 支援表格、刪除線、待辦清單
// - 外部連結一律新分頁開啟並加 rel="noopener noreferrer"
// - 圖片不自動載入，改顯示成連結：避免外部圖片被用來追蹤誰看過內容
// =============================================================================
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { cn } from "@/lib/utils";

interface MarkdownProps {
  content: string;
  className?: string;
}

export function Markdown({ content, className }: MarkdownProps) {
  return (
    <div
      className={cn(
        "prose prose-sm prose-zinc max-w-none break-words dark:prose-invert",
        "prose-headings:font-semibold prose-a:text-primary prose-code:before:content-none prose-code:after:content-none",
        "prose-code:rounded prose-code:bg-muted prose-code:px-1 prose-code:py-0.5 prose-code:font-normal",
        className,
      )}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) => {
            const external = !!href && /^https?:\/\//.test(href);
            return (
              <a href={href} target={external ? "_blank" : undefined} rel={external ? "noopener noreferrer" : undefined}>
                {children}
              </a>
            );
          },
          img: ({ src, alt }) => {
            const url = typeof src === "string" && /^https?:\/\//.test(src) ? src : undefined;
            const label = alt || url || "";
            return url ? (
              <a href={url} target="_blank" rel="noopener noreferrer nofollow">
                🖼 {label}
              </a>
            ) : (
              <span>{label}</span>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
