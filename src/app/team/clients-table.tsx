"use client";

// The list of clients on the team home page (redesigned with Mike, 8 Dec
// 2026, in the style of the client and cohort pages): a white panel with a
// search box, a cohort list and quick filters, then one row per client with
// their initials, cohort, and a label for each assessment that ends with
// its report ("Report to release", "Report released"). The whole row opens
// the client; a report label opens that report. On a phone each client is a
// small card.

import Link from "next/link";
import { useMemo, useState } from "react";

import { inView, STEP_ORDER, stepOf, VIEWS, type Step, type View } from "@/lib/campaigns/client-list.ts";
import type { AssessmentStatus, ClientListItem } from "@/lib/server/campaigns.ts";

import { Arrow, initials } from "./cohorts/parts.tsx";

type Column = "name" | "pre" | "post";
type Row = ClientListItem & { preStep: Step; postStep: Step };
type Sort = { by: Column; up: boolean };

function compare(a: Row, b: Row, by: Column): number {
  const text = (x: string, y: string) => x.localeCompare(y, "en-GB", { sensitivity: "base" });
  const step = (s: Step) => STEP_ORDER.indexOf(s.step) * 2 + (s.overdue ? 0 : 1);
  switch (by) {
    case "name":
      return text(a.name, b.name);
    case "pre":
      return step(a.preStep) - step(b.preStep);
    case "post":
      return step(a.postStep) - step(b.postStep);
  }
}

function Header({ by, sort, onSort, children }: { by: Column; sort: Sort; onSort: (next: Sort) => void; children: string }) {
  const on = sort.by === by;
  return (
    <th className="clients-th" aria-sort={on ? (sort.up ? "ascending" : "descending") : "none"}>
      <button type="button" onClick={() => onSort({ by, up: on ? !sort.up : true })} className={`clients-sort ${on ? "clients-sort-on" : ""}`}>
        {children}
        <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden className={on ? "" : "opacity-0"}>
          <path d={on && !sort.up ? "M2.5 7.5L6 4l3.5 3.5" : "M2.5 4.5L6 8l3.5-3.5"} />
        </svg>
      </button>
    </th>
  );
}

/** One assessment's label; once submitted, the label opens its report. */
function StepCell({ step, a, label }: { step: Step; a: AssessmentStatus | null; label: string }) {
  const className =
    step.step === "not-sent"
      ? "status-not-sent"
      : step.step === "released"
        ? "status-completed"
        : step.overdue
          ? "status-overdue"
          : "status-sent";
  return (
    <td data-label={label} className="clients-td">
      <span className="flex flex-wrap items-center gap-2">
        {a && (step.step === "to-release" || step.step === "released") ? (
          <Link href={`/team/report/${a.id}`} target="_blank" rel="noopener" className={`status-label status-link ${className}`}>
            {step.text}
            <Arrow external />
          </Link>
        ) : (
          <span className={`status-label ${className}`}>{step.text}</span>
        )}
      </span>
    </td>
  );
}

function Search({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className="clients-search">
      <span className="sr-only">Search by name</span>
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
        <circle cx="8.5" cy="8.5" r="5.25" />
        <path d="M12.5 12.5l4 4" />
      </svg>
      <input type="search" value={value} placeholder="Search by name" onChange={(e) => onChange(e.currentTarget.value)} />
    </label>
  );
}

export function ClientsTable({ clients, title }: { clients: ClientListItem[]; title: string }) {
  const [search, setSearch] = useState("");
  const [cohort, setCohort] = useState("");
  const [view, setView] = useState<View>("all");
  const [sort, setSort] = useState<Sort>({ by: "name", up: true });
  const cohorts = useMemo(() => [...new Set(clients.flatMap((c) => c.cohorts))].sort(), [clients]);
  const rows: Row[] = useMemo(() => clients.map((c) => ({ ...c, preStep: stepOf(c.pre), postStep: stepOf(c.post) })), [clients]);

  // Search and cohort narrow the list first; the quick filters count within that.
  const narrowed = useMemo(() => {
    const words = search.trim().toLowerCase();
    return rows
      .filter((c) => !words || c.name.toLowerCase().includes(words))
      .filter((c) => !cohort || (cohort === "-" ? c.cohorts.length === 0 : c.cohorts.includes(cohort)));
  }, [rows, search, cohort]);
  const shown = useMemo(
    () =>
      narrowed
        .filter((c) => inView(view, c.preStep, c.postStep))
        .sort((a, b) => (sort.up ? 1 : -1) * (compare(a, b, sort.by) || compare(a, b, "name"))),
    [narrowed, view, sort],
  );

  return (
    <section className="client-panel bg-panel" aria-labelledby="client-list">
      <div className="flex flex-wrap items-center justify-between gap-4 px-6 pt-6 sm:px-7 sm:pt-7">
        <div className="flex items-center gap-3">
          <h2 id="client-list" className="heading-2">
            {title}
          </h2>
          <span className="tag">{clients.length}</span>
        </div>
        <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-center">
          <Search value={search} onChange={setSearch} />
          {cohorts.length > 0 && (
            <label className="picker">
              <span className="sr-only">Cohort</span>
              <select value={cohort} onChange={(e) => setCohort(e.currentTarget.value)}>
                <option value="">All cohorts</option>
                {cohorts.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
                <option value="-">In no cohort</option>
              </select>
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="picker-chevron">
                <path d="M5.5 8l4.5 4.5L14.5 8" />
              </svg>
            </label>
          )}
        </div>
      </div>

      <div className="mt-6 flex flex-wrap gap-2 px-6 sm:px-7" role="group" aria-label="Show">
        {VIEWS.map((v) => {
          const n = narrowed.filter((c) => inView(v.key, c.preStep, c.postStep)).length;
          return (
            <button
              key={v.key}
              type="button"
              aria-pressed={view === v.key}
              onClick={() => setView(v.key)}
              className={`view-chip ${view === v.key ? "view-chip-on" : ""} ${v.key === "to-release" && n > 0 ? "view-chip-alert" : ""}`}
            >
              {v.label}
              <span className="tabular-nums">{n}</span>
            </button>
          );
        })}
      </div>

      <p className="sr-only" role="status">
        {shown.length} of {clients.length} clients shown
      </p>
      {shown.length === 0 ? (
        <div className="m-6 border border-dashed border-ink/20 p-8 text-muted sm:m-7">No client matches.</div>
      ) : (
        <div className="mt-4 px-6 pb-3 sm:px-7">
          <table className="stack-table table clients-table">
            <colgroup>
              <col className="w-[40%]" />
              <col />
              <col />
              <col className="w-12" />
            </colgroup>
            <thead>
              <tr>
                <Header by="name" sort={sort} onSort={setSort}>Client</Header>
                <Header by="pre" sort={sort} onSort={setSort}>Pre-program</Header>
                <Header by="post" sort={sort} onSort={setSort}>Post-program</Header>
                <th className="clients-th w-12">
                  <span className="sr-only">Open</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((c) => (
                <tr key={c.id} className="clients-row">
                  <td className="clients-td">
                    <span className="flex min-w-0 items-center gap-3.5">
                      <span className="face" aria-hidden>
                        {initials(c.name)}
                      </span>
                      <span className="flex min-w-0 flex-col items-start gap-1.5">
                        <Link href={`/team/clients/${c.id}`} className="clients-name">
                          {c.name}
                        </Link>
                        <span className="flex max-w-full flex-wrap gap-1.5">
                          {c.cohorts.length > 0 ? (
                            c.cohorts.map((name) => (
                              <span key={name} className="tag tag-cohort">
                                {name}
                              </span>
                            ))
                          ) : (
                            <span className="tag tag-cohort text-muted">No cohort</span>
                          )}
                        </span>
                      </span>
                    </span>
                  </td>
                  <StepCell step={c.preStep} a={c.pre} label="Pre-program" />
                  <StepCell step={c.postStep} a={c.post} label="Post-program" />
                  <td className="clients-td clients-open-cell">
                    <span className="clients-open" aria-hidden>
                      <Arrow />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
