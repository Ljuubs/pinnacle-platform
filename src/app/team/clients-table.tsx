"use client";

// The list of clients on the team home page (review items 5 and 10): search
// by name, filter by cohort, sort by any column, and a Report column that
// shows which reports are waiting to be released. On a phone each client is
// a small card.

import Link from "next/link";
import { useMemo, useState } from "react";

import type { ClientListItem, LoginState } from "@/lib/server/campaigns.ts";

import { kindLabel } from "../format.ts";
import { StatusText } from "./status.tsx";

type Column = "name" | "cohort" | "assessment" | "report" | "login";

const STAGE_ORDER = { "not-started": 0, "in-progress": 1, submitted: 2 } as const;
const REPORT_ORDER = { waiting: 0, released: 1 } as const;
const LOGIN_ORDER: Record<LoginState, number> = { none: 0, removed: 1, invited: 2, active: 3 };
const LOGIN_LABEL: Record<LoginState, string> = {
  none: "No login",
  invited: "Invitation sent",
  active: "Has a login",
  removed: "Access removed",
};

function compare(a: ClientListItem, b: ClientListItem, by: Column): number {
  const text = (x: string, y: string) => x.localeCompare(y, "en-GB", { sensitivity: "base" });
  switch (by) {
    case "name":
      return text(a.name, b.name);
    case "cohort":
      return text(a.cohorts.join(", ") || "~", b.cohorts.join(", ") || "~");
    case "assessment":
      return (
        (a.latest ? STAGE_ORDER[a.latest.stage] : -1) - (b.latest ? STAGE_ORDER[b.latest.stage] : -1) ||
        Number(b.latest?.overdue ?? false) - Number(a.latest?.overdue ?? false)
      );
    case "report":
      return (a.report ? REPORT_ORDER[a.report] : 2) - (b.report ? REPORT_ORDER[b.report] : 2);
    case "login":
      return LOGIN_ORDER[a.login ?? "none"] - LOGIN_ORDER[b.login ?? "none"];
  }
}

type Sort = { by: Column; up: boolean };

function Header({
  by,
  sort,
  onSort,
  children,
  last,
}: {
  by: Column;
  sort: Sort;
  onSort: (next: Sort) => void;
  children: string;
  last?: boolean;
}) {
  const on = sort.by === by;
  return (
    <th className={`py-1 font-normal ${last ? "" : "pr-3"}`} aria-sort={on ? (sort.up ? "ascending" : "descending") : "none"}>
      <button
        type="button"
        onClick={() => onSort({ by, up: on ? !sort.up : true })}
        className={`inline-flex min-h-11 items-center gap-1.5 ${on ? "text-ink" : "hover:text-ink"}`}
      >
        {children}
        <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden className={on ? "" : "opacity-0"}>
          <path d={on && !sort.up ? "M2.5 7.5L6 4l3.5 3.5" : "M2.5 4.5L6 8l3.5-3.5"} />
        </svg>
      </button>
    </th>
  );
}

export function ClientsTable({ clients }: { clients: ClientListItem[] }) {
  const [search, setSearch] = useState("");
  const [cohort, setCohort] = useState("");
  const [sort, setSort] = useState<Sort>({ by: "name", up: true });
  const cohorts = useMemo(() => [...new Set(clients.flatMap((c) => c.cohorts))].sort(), [clients]);
  // Admins only: the login column.
  const logins = clients.some((c) => c.login !== undefined);

  const shown = useMemo(() => {
    const words = search.trim().toLowerCase();
    return clients
      .filter((c) => !words || c.name.toLowerCase().includes(words))
      .filter((c) => !cohort || (cohort === "-" ? c.cohorts.length === 0 : c.cohorts.includes(cohort)))
      .sort((a, b) => (sort.up ? 1 : -1) * (compare(a, b, sort.by) || compare(a, b, "name")));
  }, [clients, search, cohort, sort]);

  return (
    <>
      <div className="mb-6 flex flex-wrap items-end gap-4">
        <label className="flex min-w-0 flex-1 basis-56 flex-col gap-2">
          <span className="text-sm text-muted">Search by name</span>
          <input type="search" value={search} onChange={(e) => setSearch(e.currentTarget.value)} className="field" />
        </label>
        {cohorts.length > 0 && (
          <label className="flex flex-col gap-2">
            <span className="text-sm text-muted">Cohort</span>
            <select value={cohort} onChange={(e) => setCohort(e.currentTarget.value)} className="field">
              <option value="">All cohorts</option>
              {cohorts.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
              <option value="-">In no cohort</option>
            </select>
          </label>
        )}
      </div>
      <p className="sr-only" role="status">
        {shown.length} of {clients.length} clients shown
      </p>
      {shown.length === 0 ? (
        <p className="border-t border-ink/10 py-6 text-sm text-muted">No client matches.</p>
      ) : (
        <table className="stack-table table">
          <thead className="text-muted">
            <tr>
              <Header by="name" sort={sort} onSort={setSort}>Client</Header>
              <Header by="cohort" sort={sort} onSort={setSort}>Cohort</Header>
              <Header by="assessment" sort={sort} onSort={setSort}>Latest assessment</Header>
              <Header by="report" sort={sort} onSort={setSort} last={!logins}>
                Report
              </Header>
              {logins && (
                <Header by="login" sort={sort} onSort={setSort} last>
                  Login
                </Header>
              )}
            </tr>
          </thead>
          <tbody>
            {shown.map((c) => (
              <tr key={c.id} className="border-t border-ink/10 align-top">
                <td className="py-3 pr-3">
                  <Link href={`/team/clients/${c.id}`} className="link">
                    {c.name}
                  </Link>
                </td>
                <td data-label="Cohort" className="py-3 pr-3 text-muted">
                  {c.cohorts.join(", ") || "None"}
                </td>
                <td data-label="Latest assessment" className="py-3 pr-3">
                  {c.latest ? (
                    <>
                      {kindLabel(c.latest.kind)}: <StatusText stage={c.latest} />
                    </>
                  ) : (
                    <span className="text-muted">None yet</span>
                  )}
                </td>
                <td data-label="Report" className={logins ? "py-3 pr-3" : "py-3"}>
                  {c.report === "waiting" ? (
                    <span className="notice !pl-2">Waiting to be released</span>
                  ) : c.report === "released" ? (
                    "Released"
                  ) : (
                    <span className="text-muted">Not yet</span>
                  )}
                </td>
                {logins && (
                  <td data-label="Login" className={`py-3 ${c.login === "active" ? "" : "text-muted"}`}>
                    {LOGIN_LABEL[c.login ?? "none"]}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
