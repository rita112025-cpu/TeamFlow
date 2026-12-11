// =============================================================================
// AuthHeading：Auth 頁面的標題與副標
// =============================================================================
export function AuthHeading({ title, subtitle }: { title: string; subtitle?: React.ReactNode }) {
  return (
    <div className="mb-6 space-y-1.5">
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
    </div>
  );
}

/** 「或」分隔線（Google 按鈕與 Email 表單之間） */
export function OrDivider({ label }: { label: string }) {
  return (
    <div className="relative my-5 flex items-center">
      <span className="h-px flex-1 bg-border" />
      <span className="px-3 text-xs uppercase text-muted-foreground">{label}</span>
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}
