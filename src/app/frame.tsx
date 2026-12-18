// The frames every page sits in (design pass, 3 Dec 2026).
//
// - Team pages: a black side menu with the logo, and a light working area.
// - Client portal: slate-blue, as in the report's content pages.
// - Sign-in pages: the report cover photograph beside a black panel.
//
// Each frame sets a "surface" (see globals.css), so the forms and tables
// inside pick the right colours on their own.

import Image from "next/image";
import Link from "next/link";

import { signOut } from "./actions.ts";
import { Loader } from "./loader.tsx";
import { NavLinks, type NavLink } from "./nav-links.tsx";

const ROLE_LABEL = {
  admin: "Admin",
  coach: "Coach / therapist",
  client: "Client",
} as const;

export function Logo({ className = "w-[7.5rem]" }: { className?: string }) {
  return (
    <Image
      src="/brand/pinnacle-logo-white.png"
      alt="Pinnacle"
      width={1200}
      height={215}
      priority
      className={className}
    />
  );
}

const PREVIEW_NOTE = "Build preview: invented people only.";

/** The signed-in person's initials, for the round badge in the menu. */
function initials(name: string) {
  const words = name.replace(/\(.*?\)/g, "").replace(/@.*/, "").trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? words[0][0] + words[words.length - 1][0] : (words[0] ?? "?").slice(0, 2);
  return letters.toUpperCase();
}

/** Who is signed in, and Sign out (at the foot of the side menu, or under "Settings" on a phone). */
function Account({ name, role }: { name: string; role: keyof typeof ROLE_LABEL }) {
  return (
    <div className="nav-account">
      <div className="flex min-w-0 items-center gap-3">
        <span className="nav-avatar" aria-hidden>
          {initials(name)}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm">{name}</p>
          <span className="tag tag-small mt-1">{ROLE_LABEL[role]}</span>
        </div>
      </div>
      <form action={signOut}>
        <button type="submit" className="nav-sign-out">
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="h-4 w-4 shrink-0">
            <path d="M8 3.5H4v13h4M13 6.5l3.5 3.5-3.5 3.5M16.5 10H8" />
          </svg>
          Sign out
        </button>
      </form>
    </div>
  );
}

export function Frame({
  name,
  role,
  links = [],
  wide = false,
  full = false,
  children,
}: {
  name: string;
  role: keyof typeof ROLE_LABEL;
  links?: NavLink[];
  /** Wider working area, for the designed report and analytics. */
  wide?: boolean;
  /** The whole width of the screen, for pages laid out in columns (the client page). */
  full?: boolean;
  children: React.ReactNode;
}) {
  if (role === "client") return <PortalFrame name={name}>{children}</PortalFrame>;
  return (
    <div className="surface-light flex min-h-full flex-1 flex-col md:flex-row">
      <div className="surface-dark md:w-72 md:shrink-0">
        <aside className="surface-dark relative flex flex-col gap-5 px-5 py-6 md:sticky md:top-0 md:h-screen md:gap-12 md:overflow-y-auto md:px-6 md:py-10">
          <div className="flex items-center justify-between md:px-3">
            <Link href="/team" aria-label="Pinnacle: clients" className="flex min-h-11 items-center">
              <Logo />
            </Link>
          </div>
          <NavLinks links={links} account={<Account name={name} role={role} />} />
          <div className="hidden flex-col gap-3 md:mt-auto md:flex">
            <p className="nav-preview">
              <span className="marker marker-filled !h-1.5 !w-1.5" aria-hidden />
              Preview: invented people only
            </p>
            <Account name={name} role={role} />
          </div>
        </aside>
      </div>
      <main className="min-w-0 flex-1">
        <div className={`w-full px-5 py-10 sm:px-10 md:py-14 lg:px-16 ${full ? "max-w-[112rem]" : wide ? "max-w-6xl" : "max-w-5xl"}`}>
          {children}
        </div>
      </main>
    </div>
  );
}

/** The client portal: slate-blue, with the report's textured photograph at the foot. */
function PortalFrame({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div className="surface-slate relative flex min-h-full flex-1 flex-col overflow-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[70vh] bg-[url('/report/attachment.jpg')] bg-[length:1800px_auto] bg-[position:center_88%] bg-no-repeat opacity-90 [mask-image:linear-gradient(to_bottom,transparent,black_45%)]"
      />
      <header className="relative flex flex-wrap items-center justify-between gap-4 px-5 py-6 sm:px-10 md:px-[5.5rem] md:py-10">
        <Link href="/portal" aria-label="Pinnacle: your assessments">
          <Logo />
        </Link>
        <nav className="flex items-center gap-6 text-sm text-ink">
          <span>{name}</span>
          <form action={signOut}>
            <button type="submit" className="link inline-flex min-h-11 items-center">
              Sign out
            </button>
          </form>
        </nav>
      </header>
      <main className="relative flex-1 px-5 pb-24 pt-8 sm:px-10 md:px-[5.5rem] md:pt-16">
        <div className="max-w-5xl">{children}</div>
      </main>
      <footer className="relative px-5 pb-8 text-xs text-ink sm:px-10 md:px-[5.5rem]">
        {PREVIEW_NOTE} Information private and confidential. Copyright 2026 Pinnacle.
      </footer>
    </div>
  );
}

/** Sign-in, password and two-factor pages: the report cover beside a black panel. */
export function AuthFrame({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="surface-dark flex min-h-full flex-1 flex-col lg:grid lg:grid-cols-[1fr_minmax(30rem,35rem)]">
      <div className="relative flex min-h-56 flex-col justify-between bg-pinnacle-gray-blue bg-[url('/report/cover.jpg')] bg-cover bg-[position:center_70%] px-6 py-8 sm:px-10 lg:min-h-full lg:px-16 lg:py-14">
        <Logo className="w-32 lg:w-[10.5rem]" />
        <div className="mt-16 lg:mt-0">
          <p className="font-display text-5xl leading-[1.02] tracking-[-0.01em] text-white lg:text-7xl">
            Summit
            <br />
            Assessment
          </p>
          <p className="mt-6 text-sm text-white/75">Psychedelic-enhanced leadership development</p>
          <p className="mt-10 hidden text-xs text-white/55 lg:block">
            Information private and confidential. Copyright 2026 Pinnacle.
          </p>
        </div>
      </div>
      <main className="auth flex flex-1 flex-col justify-center px-6 py-12 sm:px-10 lg:px-20">
        <div className="w-full max-w-sm">
          <h1 className="heading-1 mb-6">{title}</h1>
          {children}
        </div>
      </main>
    </div>
  );
}

/** Shown while a page loads. */
export const Loading = () => <Loader />;
