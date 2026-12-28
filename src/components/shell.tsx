"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { BarChart3, Briefcase, Columns3, Crosshair, ListChecks, Mail, Moon, Plus, Radar, Sun, UserRound } from "lucide-react";
import { Spinner } from "./ui";

const LINKS = [
  { href: "/", label: "Radar", icon: Radar },
  { href: "/jobs", label: "Jobs", icon: Briefcase },
  { href: "/tracker", label: "Tracker", icon: ListChecks },
  { href: "/pipeline", label: "Pipeline", icon: Columns3 },
  { href: "/outreach", label: "Outreach", icon: Mail },
  { href: "/capture", label: "Capture", icon: Crosshair },
  { href: "/stats", label: "Stats", icon: BarChart3 },
  { href: "/profile", label: "Profile", icon: UserRound },
] as const;

/** The phone tab bar fits six; Capture and Stats stay in the desktop sidebar. */
const MOBILE = new Set(["/", "/jobs", "/tracker", "/pipeline", "/outreach", "/profile"]);

function isActive(path: string, href: string) {
  return href === "/" ? path === "/" || path.startsWith("/leads/") && path !== "/leads/new" : path.startsWith(href);
}

/** Icon that turns into a spinner on the link you just clicked, until the page arrives. */
function NavIcon({ icon: Icon, className }: { icon: (typeof LINKS)[number]["icon"]; className: string }) {
  const { pending } = useLinkStatus();
  return pending ? <Spinner className="h-4 w-4" /> : <Icon className={className} strokeWidth={2} />;
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="group flex items-center gap-2.5 font-semibold tracking-tight">
      <span className="relative grid h-8 w-8 place-items-center overflow-hidden rounded-xl bg-zinc-950 shadow-card ring-1 ring-white/10">
        <span className="radar-sweep absolute inset-0 rounded-full opacity-80" />
        <span className="absolute h-5 w-5 rounded-full border border-emerald-400/40" />
        <span className="absolute h-2.5 w-2.5 rounded-full border border-emerald-400/60" />
        <span className="relative h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
      </span>
      {!compact && <span className="text-[15px]">Radar</span>}
    </Link>
  );
}

export function ThemeToggle() {
  const [dark, setDark] = useState<boolean | null>(null);
  useEffect(() => setDark(document.documentElement.classList.contains("dark")), []);
  const toggle = () => {
    const next = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.add("theme-switching");
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("theme", next ? "dark" : "light");
    } catch {}
    setDark(next);
    setTimeout(() => document.documentElement.classList.remove("theme-switching"), 300);
  };
  return (
    <button
      type="button"
      onClick={toggle}
      className="btn-quiet h-9 w-9 rounded-xl p-0"
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      title={dark ? "Light mode" : "Dark mode"}
    >
      <Sun className="h-4 w-4 scale-0 rotate-90 transition-transform duration-300 dark:scale-100 dark:rotate-0" />
      <Moon className="absolute h-4 w-4 scale-100 rotate-0 transition-transform duration-300 dark:scale-0 dark:-rotate-90" />
    </button>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  if (path === "/login") return <>{children}</>;

  return (
    <div className="min-h-dvh">
      <div className="app-backdrop pointer-events-none fixed inset-x-0 top-0 h-[420px]" />

      {/* desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-line bg-surface/70 px-3 py-4 backdrop-blur-xl lg:flex">
        <div className="px-2">
          <Logo />
        </div>
        <Link href="/leads/new" className="btn-accent mt-6 w-full justify-start">
          <Plus className="h-4 w-4" /> Add lead
        </Link>
        <nav className="mt-4 flex flex-col gap-0.5">
          {LINKS.map((l) => {
            const active = isActive(path, l.href);
            return (
              <Link
                key={l.href}
                href={l.href}
                className={`group relative flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors duration-150 active:scale-[0.98] ${
                  active ? "bg-surface-2 text-fg" : "text-muted hover:bg-surface-2/70 hover:text-fg"
                }`}
              >
                {active && <span className="absolute top-1/2 left-0 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-accent" />}
                <NavIcon icon={l.icon} className={`h-4 w-4 ${active ? "text-accent" : ""}`} />
                {l.label}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto flex items-center justify-between px-2">
          <span className="text-xs text-muted">
            Press <span className="kbd">N</span> to add
          </span>
          <ThemeToggle />
        </div>
      </aside>

      {/* mobile top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-surface/80 px-4 backdrop-blur-xl lg:hidden">
        <Logo />
        <div className="flex items-center gap-1">
          <ThemeToggle />
          <Link href="/leads/new" className="btn-accent btn-sm h-9 rounded-xl px-3" aria-label="Add lead">
            <Plus className="h-4 w-4" /> Add
          </Link>
        </div>
      </header>

      <div className="relative lg:pl-60">
        <main className="mx-auto max-w-6xl px-4 pt-6 pb-28 sm:px-6 lg:px-10 lg:pt-10 lg:pb-14">{children}</main>
      </div>

      {/* mobile tab bar */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t border-line bg-surface/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden">
        {LINKS.filter((l) => MOBILE.has(l.href)).map((l) => {
          const active = isActive(path, l.href);
          return (
            <Link
              key={l.href}
              href={l.href}
              className={`flex flex-col items-center gap-1 py-2 text-[9.5px] font-medium transition-colors active:scale-95 ${
                active ? "text-accent" : "text-muted"
              }`}
            >
              <NavIcon icon={l.icon} className="h-5 w-5" />
              {l.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
