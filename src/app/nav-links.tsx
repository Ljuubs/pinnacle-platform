"use client";

// The team side menu (restyled 18 Dec 2026 to match the client page,
// Clients list and coach dashboard): each page is a row with a small line
// icon in a square tile. The page you are on sits on a lifted row with a
// violet rule at its left and a violet tile, as the count tiles mark what
// needs attention. On a phone (review item 9) the menu is one slim row of
// labels, the current one filled; beside the logo, "Settings" (Mike, 4 Dec
// 2026) opens the settings pages and signing out ("Account" for a coach,
// who has no settings pages).

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef } from "react";

export type NavIcon = "dashboard" | "clients" | "cohorts" | "analytics" | "messages" | "content" | "access" | "emails";

export type NavLink = { href: string; label: string; group?: string; icon?: NavIcon };

const ICON_PATHS: Record<NavIcon, string> = {
  dashboard: "M3.5 3.5h5.5v6H3.5zM11 3.5h5.5v3.5H11zM11 9h5.5v7.5H11zM3.5 11.5h5.5v5H3.5z",
  clients: "M7.5 9.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2.5 16.5c0-2.8 2.2-4.5 5-4.5s5 1.7 5 4.5M13 3.8a3 3 0 0 1 0 5.4M14.5 12.2c1.8.5 3 1.9 3 4.3",
  cohorts: "M3 5.5h14M3 10h14M3 14.5h14M6 3.5v13",
  analytics: "M5 16.5V9M10 16.5V4M15 16.5V11.5",
  messages: "M3.5 4.5h13v9h-7l-4 3v-3h-2z",
  content: "M5 3h7l3 3v11H5zM12 3v3h3M7.5 10h5M7.5 13h5",
  access: "M12.5 11a3.5 3.5 0 1 0-3.3-2.3L3.5 14.4V16.5h2.5V15h1.5v-1.5H9l1.3-1.3a3.5 3.5 0 0 0 2.2.8zM13.5 6.5h.01",
  emails: "M3 5.5h14v9H3zM3.5 6l6.5 5 6.5-5",
};

export function NavGlyph({ icon, className = "h-4 w-4" }: { icon: NavIcon; className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={`${className} shrink-0`}
    >
      <path d={ICON_PATHS[icon]} />
    </svg>
  );
}

/** One page in the menu: an icon tile, then the label. */
function NavItem({ link, on }: { link: NavLink; on: boolean }) {
  return (
    <Link href={link.href} aria-current={on ? "page" : undefined} className={`nav-item ${on ? "nav-item-on" : ""}`}>
      {link.icon && (
        <span className="nav-tile" aria-hidden>
          <NavGlyph icon={link.icon} />
        </span>
      )}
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
        <ul className="flex flex-wrap gap-1">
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
        <div className="surface-dark absolute right-0 z-40 mt-2 flex w-72 flex-col gap-4 border border-ink/15 p-4 shadow-xl">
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
            {group && <p className="eyebrow mb-3 px-3">{group}</p>}
            <ul className="flex flex-col gap-1">
              {links
                .filter((l) => (l.group ?? "") === group)
                .map((l) => (
                  <li key={l.href}>
                    <NavItem link={l} on={current(l.href)} />
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </nav>
    </>
  );
}
