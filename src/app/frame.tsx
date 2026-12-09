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
import { myTitle, unreadCount } from "@/lib/server/team.ts";

const ROLE_LABEL = {
  admin: "Admin",
  coach: "Coach",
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

/** Who is signed in, and Sign out (in the side menu, or under "More" on a phone). */
function Account({ name, role, label }: { name: string; role: keyof typeof ROLE_LABEL; label?: string }) {
  return (
    <div className="border-t border-ink/15 pt-3 text-sm md:border-0 md:pt-0">
      <p>{name}</p>
      <div className="flex items-center gap-2 text-xs text-muted">
        <span>{label ?? ROLE_LABEL[role]}</span>
        <span aria-hidden>·</span>
        <form action={signOut}>
          <button type="submit" className="link inline-flex min-h-11 items-center md:min-h-6">
            Sign out
          </button>
        </form>
      </div>
    </div>
  );
}

export async function Frame({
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
  // Messages shows how many conversations hold something unread.
  const title = role === "coach" ? await myTitle() : null;
  const label = title === "therapist" ? "Therapist" : undefined;
  const counts: Record<string, number> = links.some((l) => l.href === "/team/messages") ? { "/team/messages": await unreadCount() } : {};
  return (
    <div className="surface-light flex min-h-full flex-1 flex-col md:flex-row">
      <div className="surface-dark md:w-64 md:shrink-0">
        <aside className="surface-dark flex flex-col gap-6 px-5 py-6 md:sticky md:top-0 md:h-screen md:gap-14 md:px-8 md:py-10">
          <div className="flex items-center justify-between">
            <Link href="/team" aria-label="Pinnacle: clients" className="flex min-h-11 items-center">
              <Logo />
            </Link>
          </div>
          <NavLinks links={links} counts={counts} account={<Account name={name} role={role} label={label} />} />
          <div className="hidden flex-col gap-4 border-t border-ink/15 pt-5 text-sm md:mt-auto md:flex">
            <p className="text-xs text-muted">{PREVIEW_NOTE}</p>
            <Account name={name} role={role} label={label} />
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
