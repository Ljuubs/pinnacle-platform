"use client";

// One coach or therapist's clients as a grid: a row per client, a tick box
// per report section, one Save (review item 4). Removing a client asks
// first and can be undone for 30 seconds; so can a save.

import { useEffect, useState, useTransition } from "react";

import { assignCoachClient, putCoachClientBack, removeCoachClientNow, saveCoachSections } from "../actions.ts";
import { BinIcon, ConfirmButton, useUndo } from "../undo.tsx";

type Grid = Record<string, string[]>;

export function CoachAccess({
  coachId,
  coachName,
  sections,
  assigned,
  unassigned,
}: {
  coachId: string;
  coachName: string;
  sections: { id: string; name: string }[];
  assigned: { clientId: string; name: string; sections: string[] }[];
  unassigned: { id: string; name: string }[];
}) {
  const undo = useUndo();
  const saved: Grid = Object.fromEntries(assigned.map((a) => [a.clientId, a.sections]));
  const [grid, setGrid] = useState<Grid>(saved);
  const [pending, start] = useTransition();
  const savedKey = JSON.stringify(saved);
  // A fresh copy from the server (after a save, an undo or an assignment) replaces the ticks.
  const [base, setBase] = useState(savedKey);
  if (base !== savedKey) {
    setBase(savedKey);
    setGrid(JSON.parse(savedKey) as Grid);
  }
  const changed = JSON.stringify(grid) !== savedKey;

  useEffect(() => {
    if (!changed) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed]);

  const toggle = (clientId: string, section: string) =>
    setGrid((g) => {
      const now = g[clientId] ?? [];
      return { ...g, [clientId]: now.includes(section) ? now.filter((s) => s !== section) : [...now, section] };
    });

  const save = () =>
    start(async () => {
      const before = JSON.parse(savedKey) as Grid;
      const outcome = await saveCoachSections(coachId, grid);
      if (outcome?.error) return undo.say(outcome.error);
      undo.done(`Report sections saved for ${coachName}`, () => saveCoachSections(coachId, before));
    });

  return (
    <div>
      {assigned.length === 0 ? (
        <p className="mb-4 text-sm text-muted">No clients assigned.</p>
      ) : (
        <>
          <table className="stack-table table mb-4">
            <thead>
              <tr>
                <th className="py-2 pr-3 font-normal">Client</th>
                {sections.map((s) => (
                  <th key={s.id} className="py-2 pr-3 text-center font-normal">
                    {s.name}
                  </th>
                ))}
                <th className="w-12 py-2 font-normal">
                  <span className="sr-only">Remove</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {assigned.map((a) => (
                <tr key={a.clientId} className="align-middle">
                  <td className="py-2 pr-3">{a.name}</td>
                  {sections.map((s) => (
                    <td key={s.id} data-label={s.name} className="py-2 pr-3 sm:text-center">
                      <label className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center">
                        <input
                          type="checkbox"
                          className="h-4 w-4 accent-[var(--pinnacle-violet)]"
                          checked={(grid[a.clientId] ?? []).includes(s.id)}
                          onChange={() => toggle(a.clientId, s.id)}
                          aria-label={`${s.name} open to ${coachName} for ${a.name}`}
                        />
                      </label>
                    </td>
                  ))}
                  <td className="row-action py-1 text-right">
                    <ConfirmButton
                      label={`Remove ${a.name} from ${coachName}`}
                      question={`Remove ${a.name} from ${coachName}?`}
                      detail={`${coachName} will no longer see ${a.name} or any of their report sections.`}
                      confirm="Remove"
                      onConfirm={async () => {
                        const outcome = await removeCoachClientNow(coachId, a.clientId);
                        if (outcome?.error) return undo.say(outcome.error);
                        undo.done(`${a.name} removed from ${coachName}`, () =>
                          putCoachClientBack(coachId, a.clientId, a.sections),
                        );
                      }}
                    >
                      <BinIcon />
                    </ConfirmButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mb-6 flex flex-wrap items-center gap-4">
            <button type="button" className="button" disabled={!changed || pending} onClick={save}>
              {pending ? "Saving…" : "Save report sections"}
            </button>
            {changed && <span className="text-sm text-muted">Unsaved changes</span>}
          </div>
        </>
      )}
      {unassigned.length > 0 && (
        <form
          action={(form) =>
            start(async () => {
              const outcome = await assignCoachClient(coachId, String(form.get("clientId") ?? ""));
              if (outcome?.error) undo.say(outcome.error);
            })
          }
          className="flex flex-wrap items-end gap-3"
        >
          <label className="flex flex-col gap-2">
            <span className="text-sm text-muted">Assign a client to {coachName}</span>
            <select name="clientId" required defaultValue="" className="field">
              <option value="" disabled>
                Choose a client…
              </option>
              {unassigned.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="button-quiet !py-[0.6875rem]" disabled={pending}>
            Assign
          </button>
        </form>
      )}
    </div>
  );
}
