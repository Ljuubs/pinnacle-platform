"use client";

// Which group the Analytics page shows (Mike, 8 Dec 2026): one list, All
// cohorts by default, and "+ Compare with" to add a second list for a
// comparison. Each choice is kept in the address (?a=…&b=…), so a view can
// be bookmarked or shared with another Admin.

import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";

export interface PickerGroup {
  key: string;
  label: string;
}

function address(path: string, a: string, b?: string) {
  const params = new URLSearchParams();
  if (a !== "all") params.set("a", a);
  if (b) params.set("b", b);
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}

function Chevron() {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="picker-chevron">
      <path d="M5.5 8l4.5 4.5L14.5 8" />
    </svg>
  );
}

export function GroupPicker({ groups, a, b }: { groups: PickerGroup[]; a: string; b?: string }) {
  const router = useRouter();
  const path = usePathname();
  const [pending, startTransition] = useTransition();
  const [adding, setAdding] = useState(false);
  const go = (nextA: string, nextB?: string) => {
    startTransition(() => router.push(address(path, nextA, nextB), { scroll: false }));
  };
  const comparing = Boolean(b) || adding;
  const others = groups.filter((g) => g.key !== a);

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center" aria-busy={pending}>
      <label className="picker">
        <span className="sr-only">Show</span>
        <select
          value={a}
          onChange={(e) => {
            const next = e.target.value;
            // Choosing in the first list the group already in the second swaps them.
            go(next, b === next ? a : b);
          }}
        >
          {groups.map((g) => (
            <option key={g.key} value={g.key}>
              {g.label}
            </option>
          ))}
        </select>
        <Chevron />
      </label>

      {comparing ? (
        <div className="flex items-center gap-3">
          <span className="text-sm text-muted">vs</span>
          <label className="picker picker-second flex-1">
            <span className="sr-only">Compare with</span>
            <select
              value={b ?? ""}
              autoFocus={adding && !b}
              onChange={(e) => {
                setAdding(false);
                go(a, e.target.value);
              }}
            >
              {!b && (
                <option value="" disabled>
                  Choose a cohort
                </option>
              )}
              {others.map((g) => (
                <option key={g.key} value={g.key}>
                  {g.label}
                </option>
              ))}
            </select>
            <Chevron />
          </label>
          <button
            type="button"
            className="picker-remove"
            aria-label="Stop comparing"
            title="Stop comparing"
            onClick={() => {
              setAdding(false);
              if (b) go(a);
            }}
          >
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden className="h-4 w-4">
              <path d="M5 5l10 10M15 5L5 15" />
            </svg>
          </button>
        </div>
      ) : (
        others.length > 0 && (
          <button type="button" className="button-quiet picker-add gap-2" onClick={() => setAdding(true)}>
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden className="h-4 w-4">
              <path d="M10 4v12M4 10h12" />
            </svg>
            Compare with
          </button>
        )
      )}
    </div>
  );
}
