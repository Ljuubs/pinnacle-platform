// A row of tabs that are links (?tab=…), in the style of the Analytics views.

import Link from "next/link";

export function Tabs({ tabs, current, label }: { tabs: { key: string; label: string; href: string }[]; current: string; label: string }) {
  return (
    <nav className="mb-10 flex flex-wrap gap-x-6 gap-y-1 border-b border-ink/15 text-sm" aria-label={label}>
      {tabs.map((t) =>
        t.key === current ? (
          <span key={t.key} aria-current="page" className="-mb-px border-b-2 border-pinnacle-violet py-3">
            {t.label}
          </span>
        ) : (
          <Link key={t.key} href={t.href} className="-mb-px border-b-2 border-transparent py-3 text-muted hover:text-ink">
            {t.label}
          </Link>
        ),
      )}
    </nav>
  );
}
