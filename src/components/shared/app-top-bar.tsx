// =============================================================================
// AppTopBar：登入後「非 workspace 內」頁面的頂部列（onboarding、邀請頁）
// 左側 Logo，右側使用者選單；未登入時右側改顯示語言 / 主題切換
// =============================================================================
import Link from "next/link";

import { LocaleSwitcher } from "@/components/shared/locale-switcher";
import { Logo } from "@/components/shared/logo";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { UserMenu } from "@/components/shared/user-menu";
import type { CurrentUser } from "@/lib/auth";

export function AppTopBar({ user }: { user: CurrentUser | null }) {
  return (
    <header className="flex h-14 items-center justify-between border-b px-4 sm:px-6">
      <Link href="/" aria-label="TeamFlow" className="rounded-md">
        <Logo />
      </Link>
      {user ? (
        <UserMenu name={user.profile.full_name} email={user.email} avatarUrl={user.profile.avatar_url} />
      ) : (
        <div className="flex items-center gap-1">
          <LocaleSwitcher />
          <ThemeToggle />
        </div>
      )}
    </header>
  );
}
