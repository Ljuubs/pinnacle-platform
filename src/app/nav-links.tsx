"use client";

// The team side menu. The page you are on is marked with the report's
// filled violet ring.

import Link from "next/link";
import { usePathname } from "next/navigation";

export type NavLink = { href: string; label: string; group?: string };

export function NavLinks({ links }: { links: NavLink[] }) {
  const path = usePathname();
  const current = (href: string) =>
    href === "/team" ? path === "/team" || path.startsWith("/team/clients") : path.startsWith(href);
  const groups = [...new Set(links.map((l) => l.group ?? ""))];
  return (
    <nav className="flex flex-wrap gap-x-8 gap-y-4 md:flex-col md:gap-9">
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
                    </Link>
                  </li>
                );
              })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
