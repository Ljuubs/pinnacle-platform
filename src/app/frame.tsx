// The plain frame every signed-in page sits in: who is signed in, the way
// out, and a note that only fake people are in the system.

import Link from "next/link";

import { signOut } from "./actions.ts";

const ROLE_LABEL = { admin: "Admin", coach: "Coach / therapist", client: "Client" } as const;

export function Frame({
  name,
  role,
  links = [],
  wide = false,
  children,
}: {
  name: string;
  role: keyof typeof ROLE_LABEL;
  links?: { href: string; label: string }[];
  /** Wider page, for the designed report. */
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={`mx-auto w-full flex-1 px-5 py-10 sm:px-8 ${wide ? "max-w-4xl" : "max-w-3xl"}`}>
      <header className="mb-10 flex flex-wrap items-baseline justify-between gap-4 border-b border-pinnacle-gray-blue/40 pb-4">
        <p className="text-sm uppercase tracking-[0.3em] text-pinnacle-gray-blue">Pinnacle</p>
        <nav className="flex flex-wrap items-baseline gap-x-5 gap-y-2 text-sm">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="underline underline-offset-4">
              {l.label}
            </Link>
          ))}
          <span className="text-pinnacle-gray-blue">
            {name} · {ROLE_LABEL[role]}
          </span>
          <form action={signOut}>
            <button type="submit" className="text-pinnacle-gray-blue underline underline-offset-4">
              Sign out
            </button>
          </form>
        </nav>
      </header>
      <p className="mb-8 border-l-2 border-pinnacle-violet pl-3 text-sm text-pinnacle-gray-blue">
        Build preview: invented people only.
      </p>
      {children}
    </div>
  );
}

export const Loading = () => <p className="text-pinnacle-gray-blue">Loading…</p>;
