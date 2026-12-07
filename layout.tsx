"use client";

import { Inbox, LayoutDashboard, LogOut, Settings, SpellCheck, Trash2, Upload } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Fragment, useEffect, type ReactNode } from "react";
import { DemoBanner } from "@/components/demo-banner";
import { CreditsNote, StudyProvider } from "@/components/study";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button, cn, Logo } from "@/components/ui";
import { UploadProvider, useUpload } from "@/components/uploads";
import { useWorkspace } from "@/components/workspace";
import { isHigherEd } from "@/lib/academic";
import { m, useT } from "@/lib/i18n";

const NAV = [
  { href: "/app", label: m("Dashboard"), icon: LayoutDashboard },
  { href: "/app/inbox", label: m("To file"), icon: Inbox },
  { href: "/app/check", label: m("Text check"), icon: SpellCheck },
  { href: "/app/trash", label: m("Trash"), icon: Trash2 },
  { href: "/app/settings", label: m("Settings"), icon: Settings },
];

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <UploadProvider>
      <StudyProvider>
        <Shell>{children}</Shell>
      </StudyProvider>
    </UploadProvider>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const tr = useT();
  const { session, workspace, subjects, currentYear, signOut } = useWorkspace();
  const upload = useUpload();
  const toFile = workspace.documents.filter((d) => d.status === "needs_confirmation" && !d.deletedAt).length;
  const pathname = usePathname();
  const router = useRouter();
  const profile = workspace.profile;
  const ready = Boolean(profile?.onboardedAt);

  useEffect(() => {
    if (!ready) router.replace("/onboarding");
  }, [ready, router]);
  if (!ready || !profile) return null;

  const navLink = (active: boolean) =>
    cn(
      "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
      active ? "bg-accent-soft font-medium text-accent" : "text-muted hover:bg-surface-2 hover:text-ink",
    );

  return (
    <div className="flex min-h-dvh flex-1">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-line bg-surface px-3 py-5 md:flex">
        <Logo href="/app" className="px-3" />
        <Button onClick={() => upload()} className="mx-1 mt-7">
          <Upload className="size-4" aria-hidden />
          {tr("Upload")}
        </Button>
        <nav aria-label={tr("Main")} className="mt-5 flex flex-col gap-0.5">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined} className={navLink(pathname === href)}>
              <Icon className="size-[18px]" aria-hidden />
              {tr(label)}
              {href === "/app/inbox" && toFile > 0 && (
                <span className="ml-auto rounded-full bg-accent px-1.5 text-xs font-semibold leading-5 text-on-accent" aria-label={tr("Waiting to be filed: {n}.", { n: toFile })}>
                  {toFile}
                </span>
              )}
            </Link>
          ))}
        </nav>

        <div className="mt-7 flex min-h-0 flex-1 flex-col">
          <p className="px-3 text-xs font-medium text-faint">
            {isHigherEd(profile) ? tr("Courses") : tr("Subjects")}
            {currentYear ? `, ${currentYear.label}` : ""}
          </p>
          <nav aria-label={tr("Subjects")} className="mt-2 flex flex-col gap-0.5 overflow-y-auto">
            {subjects.map((s) => {
              const href = `/app/subjects/${s.id}`;
              return (
                <Link key={s.id} href={href} aria-current={pathname === href ? "page" : undefined} className={navLink(pathname === href)}>
                  <span className="size-2 shrink-0 rounded-full" style={{ background: s.color }} aria-hidden />
                  <span className="truncate">{s.name}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <DemoBanner className="mb-3" />
        <CreditsNote className="mb-3 px-3" />
        <div className="flex items-center gap-2 border-t border-line px-2 pt-4">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent-soft text-sm font-semibold text-accent" aria-hidden>
            {profile.displayName.charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-ink">{profile.displayName}</p>
            <p className="truncate text-xs text-muted">{session.email}</p>
          </div>
          <ThemeToggle />
          <button
            type="button"
            onClick={signOut}
            aria-label={tr("Log out")}
            title={tr("Log out")}
            className="rounded-lg p-2 text-muted transition-colors hover:bg-surface-2 hover:text-ink"
          >
            <LogOut className="size-[18px]" aria-hidden />
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-bg/90 px-4 backdrop-blur-md md:hidden">
          <Logo href="/app" />
          <div className="flex items-center">
            <ThemeToggle />
            <button type="button" onClick={signOut} aria-label={tr("Log out")} className="rounded-lg p-2 text-muted hover:text-ink">
              <LogOut className="size-[18px]" aria-hidden />
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1120px] flex-1 px-4 pb-28 pt-6 sm:px-8 md:pb-14 md:pt-10">
          <DemoBanner className="mb-6 md:hidden" />
          {children}
        </main>

        {/* Mobile tab bar */}
        <nav aria-label={tr("Main")} className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
          {NAV.map(({ href, label, icon: Icon }, i) => (
            <Fragment key={href}>
              {i === 2 && (
                <button type="button" onClick={() => upload()} aria-label={tr("Upload documents")} className="flex flex-1 flex-col items-center justify-center">
                  <span className="flex size-11 items-center justify-center rounded-full bg-accent text-on-accent shadow-card">
                    <Upload className="size-5" aria-hidden />
                  </span>
                </button>
              )}
              <Link
                href={href}
                aria-current={pathname === href ? "page" : undefined}
                className={cn("relative flex flex-1 flex-col items-center gap-1 py-2.5 text-[11px]", pathname === href ? "font-medium text-accent" : "text-muted")}
              >
                <Icon className="size-5" aria-hidden />
                {tr(label)}
                {href === "/app/inbox" && toFile > 0 && <span className="absolute right-[calc(50%-18px)] top-1.5 size-2 rounded-full bg-accent" aria-hidden />}
              </Link>
            </Fragment>
          ))}
        </nav>
      </div>
    </div>
  );
}
