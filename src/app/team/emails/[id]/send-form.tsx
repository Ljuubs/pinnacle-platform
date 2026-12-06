"use client";

// Choosing who receives an email from the library: a cohort, then all or
// some of its members who have a login.

import { useActionState, useState } from "react";

import { isTestAddress } from "@/lib/email/settings.ts";
import type { SendChoice } from "@/lib/server/library.ts";

import { sendFromLibrary } from "../../actions.ts";

export function SendForm({ id, cohorts }: { id: string; cohorts: SendChoice["cohorts"] }) {
  const [cohortId, setCohortId] = useState(cohorts[0]?.id ?? "");
  const cohort = cohorts.find((c) => c.id === cohortId);
  const reachable = cohort?.members.filter((m) => m.email) ?? [];
  const [chosen, setChosen] = useState<Set<string>>(new Set(reachable.map((m) => m.clientId)));
  const [result, run, pending] = useActionState(sendFromLibrary, null);

  if (cohorts.length === 0) return <p className="text-sm text-muted">There are no cohorts yet.</p>;

  const pick = (next: string) => {
    setCohortId(next);
    const c = cohorts.find((x) => x.id === next);
    setChosen(new Set((c?.members ?? []).filter((m) => m.email).map((m) => m.clientId)));
  };
  const toggle = (clientId: string) => {
    const next = new Set(chosen);
    if (next.has(clientId)) next.delete(clientId);
    else next.add(clientId);
    setChosen(next);
  };

  return (
    <form action={run} className="flex flex-col gap-6">
      <input type="hidden" name="id" value={id} />
      <label className="flex flex-col gap-2 sm:max-w-md">
        <span className="text-sm text-muted">Cohort</span>
        <select
          name="cohortId"
          value={cohortId}
          onChange={(e) => pick(e.currentTarget.value)}
          className="field text-sm"
        >
          {cohorts.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      {cohort && cohort.members.length === 0 ? (
        <p className="text-sm text-muted">This cohort has no members yet.</p>
      ) : (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-3 text-sm text-muted">Who receives it</legend>
          {reachable.length > 1 && (
            <button
              type="button"
              onClick={() =>
                setChosen(chosen.size === reachable.length ? new Set() : new Set(reachable.map((m) => m.clientId)))
              }
              className="mb-1 self-start text-sm text-muted link"
            >
              {chosen.size === reachable.length ? "Choose no one" : "Choose everyone"}
            </button>
          )}
          {cohort?.members.map((m) => (
            <label
              key={m.clientId}
              className={`flex flex-wrap items-baseline gap-x-2 text-sm ${m.email ? "" : "text-muted"}`}
            >
              <input
                type="checkbox"
                name="clientId"
                value={m.clientId}
                checked={chosen.has(m.clientId)}
                disabled={!m.email}
                onChange={() => toggle(m.clientId)}
              />
              {m.name}
              <span className="text-xs text-muted">
                {m.email ?? "no login, so no email"}
                {m.email && isTestAddress(m.email) ? " · test address, recorded but not sent" : ""}
              </span>
            </label>
          ))}
        </fieldset>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={pending || chosen.size === 0} className="button">
          {pending ? "Sending…" : `Send to ${chosen.size} ${chosen.size === 1 ? "person" : "people"}`}
        </button>
        {result?.error && (
          <p role="alert" className="text-sm">
            {result.error}
          </p>
        )}
        {result?.done && (
          <p role="status" className="text-sm text-muted">
            {result.done}
          </p>
        )}
      </div>
    </form>
  );
}
