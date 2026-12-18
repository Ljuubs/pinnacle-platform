"use client";

// The team side menu (restyled 18 Dec 2026 to match the client page,
// Clients list and coach dashboard). Type does the work, as on those pages:
// the program pages are set in Nohemi at heading size, the settings pages
// smaller, and the page you are on is in full ink with the violet rule of
// the count tiles at its left. No icons (Mike: a menu this short doesn't
// need them). On a phone (review item 9) the program pages are one slim
// row, the current one filled; beside the logo, "Settings" (Mike, 4 Dec
// 2026) opens the settings pages and signing out ("Account" for a coach,
// who has no settings pages).

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef } from "react";

export type NavLink = { href: string; label: string; group?: string };

/** One page in the menu. The program pages are set larger than the settings pages. */
function NavItem({ link, on, major = false }: { link: NavLink; on: boolean; major?: boolean }) {
  return (
    <Link
      href={link.href}
      aria-current={on ? "page" : undefined}
      className={`nav-item ${major ? "nav-item-major" : ""} ${on ? "nav-item-on" : ""}`}
    >
      {link.label}
    </Link>
  );
}

export function NavLinks({ links, account }: { links: NavLink[]; account?: React.ReactNode }) {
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
      <nav aria-label="Menu" className="md:hidden">
        <ul className="-mx-2 flex flex-wrap">
          {main.map((l) => (
            <li key={l.href}>
              <Link
                href={l.href}
                aria-current={current(l.href) ? "page" : undefined}
                className={`nav-chip ${current(l.href) ? "nav-chip-on" : ""}`}
              >
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {/* On a phone, Settings (or Account) sits beside the logo, so the
          program pages fit on one line. */}
      <details ref={more} className="absolute right-5 top-6 z-40 md:hidden">
        <summary
          className={`nav-chip cursor-pointer list-none gap-2 [&::-webkit-details-marker]:hidden ${rest.some((l) => current(l.href)) ? "nav-chip-on" : ""}`}
        >
          {rest.length ? "Settings" : "Account"}
          <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
            <path d="M2.5 4.5L6 8l3.5-3.5" />
          </svg>
        </summary>
        <div className="surface-dark absolute right-0 z-40 mt-2 flex w-72 flex-col gap-5 border border-ink/15 px-6 py-5 shadow-xl">
          {rest.length > 0 && (
            <ul className="flex flex-col gap-1" onClick={() => more.current?.removeAttribute("open")}>
              {rest.map((l) => (
                <li key={l.href}>
                  <NavItem link={l} on={current(l.href)} />
                </li>
              ))}
            </ul>
          )}
          {account}
        </div>
      </details>
      <nav aria-label="Menu" className="hidden md:flex md:flex-col md:gap-8">
        {groups.map((group) => (
          <div key={group}>
            {group && <p className="eyebrow mb-4">{group}</p>}
            <ul className="flex flex-col">
              {links
                .filter((l) => (l.group ?? "") === group)
                .map((l) => (
                  <li key={l.href}>
                    <NavItem link={l} on={current(l.href)} major={group === groups[0]} />
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </nav>
    </>
  );
}
