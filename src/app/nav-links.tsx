"use client";

// The team side menu. The page you are on is marked with the report's
// filled violet ring. On a phone (review item 9) the menu is one slim row:
// the program links, then "Settings" (Mike, 4 Dec 2026) for the settings
// pages and signing out; "Account" for a coach, who has no settings pages.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef } from "react";

export type NavLink = { href: string; label: string; group?: string };

/** A small violet count beside a link, such as unread conversations beside Messages. */
function Count({ n }: { n: number }) {
  if (!n) return null;
  return (
    <span className="rounded-full bg-pinnacle-violet px-1.5 py-px text-[0.6875rem] font-bold leading-4 text-white tabular-nums">
      {n > 99 ? "99+" : n}
      <span className="sr-only"> unread</span>
    </span>
  );
}

export function NavLinks({
  links,
  account,
  counts = {},
}: {
  links: NavLink[];
  account?: React.ReactNode;
  /** A number to show beside a link, by its address. */
  counts?: Record<string, number>;
}) {
  const path = usePathname();
  const current = (href: string) =>
    href === "/team"
      ? path === "/team" || path.startsWith("/team/clients")
      : href === "/team/accounts"
        ? path.startsWith(href) || path.startsWith("/team/coaches")
        : path.startsWith(href);
  const groups = [...new Set(links.map((l) => l.group ?? ""))];
  const main = links.filter((l) => (l.group ?? "") === groups[0]);
  const rest = links.filter((l) => (l.group ?? "") !== groups[0]);
  const more = useRef<HTMLDetailsElement>(null);
  return (
    <>
      <nav aria-label="Menu" className="flex items-center gap-x-5 md:hidden">
        <ul className="flex flex-1 flex-wrap gap-x-5">
          {main.map((l) => (
            <li key={l.href}>
              <Link
                href={l.href}
                aria-current={current(l.href) ? "page" : undefined}
                className={`flex min-h-11 items-center gap-2 text-sm ${current(l.href) ? "text-ink" : "text-muted"}`}
              >
                <span className={`marker !h-2 !w-2 ${current(l.href) ? "marker-filled" : "!border-transparent"}`} aria-hidden />
                {l.label}
                <Count n={counts[l.href] ?? 0} />
              </Link>
            </li>
          ))}
        </ul>
        <details ref={more} className="relative">
          <summary
            className={`flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm [&::-webkit-details-marker]:hidden ${rest.some((l) => current(l.href)) ? "text-ink" : "text-muted"}`}
          >
            {rest.length ? "Settings" : "Account"}
            <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
              <path d="M2.5 4.5L6 8l3.5-3.5" />
            </svg>
          </summary>
          <div className="surface-dark absolute right-0 z-40 mt-2 flex w-60 flex-col gap-4 border border-ink/15 p-5 shadow-xl">
            {rest.length > 0 && (
              <ul className="flex flex-col" onClick={() => more.current?.removeAttribute("open")}>
                {rest.map((l) => (
                  <li key={l.href}>
                    <Link
                      href={l.href}
                      aria-current={current(l.href) ? "page" : undefined}
                      className={`flex min-h-11 items-center text-sm ${current(l.href) ? "text-ink underline decoration-pinnacle-violet decoration-2 underline-offset-8" : "text-muted"}`}
                    >
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {account}
          </div>
        </details>
      </nav>
      <nav aria-label="Menu" className="hidden md:flex md:flex-col md:gap-9">
      {groups.map((group) => (
        <div key={group}>
          {group && <p className="eyebrow mb-3 hidden md:block">{group}</p>}
          <ul className="flex flex-wrap gap-x-5 gap-y-1 md:flex-col md:gap-0">
            {links
              .filter((l) => (l.group ?? "") === group)
              .map((l) => {
                const on = current(l.href);
                return (
                  <li key={l.href}>
                    <Link
                      href={l.href}
                      aria-current={on ? "page" : undefined}
                      className={`flex items-center gap-3 py-1.5 text-sm transition-colors md:py-2 ${on ? "text-ink" : "text-muted hover:text-ink"}`}
                    >
                      <span
                        className={`marker !h-2 !w-2 ${on ? "marker-filled" : "!border-transparent"}`}
                        aria-hidden
                      />
                      {l.label}
                      <Count n={counts[l.href] ?? 0} />
                    </Link>
                  </li>
                );
              })}
          </ul>
        </div>
      ))}
      </nav>
    </>
  );
}
