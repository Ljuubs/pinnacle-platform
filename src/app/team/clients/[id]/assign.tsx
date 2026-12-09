"use client";

// On the client's page (audit, 9 Dec 2026), an Admin adds the client to a
// cohort and assigns their coaches and therapists in place, instead of
// going to the cohort or to User access. Each person shows as what they
// are, Coach or Therapist; that is set with their access level in User
// access, never here (Mike, 9 Dec 2026).

import { useTransition } from "react";

import { assignCoachClient, joinCohort, putCoachClientBack, removeCoachClientNow } from "../../actions.ts";
import { BinIcon, ConfirmButton, useUndo } from "../../undo.tsx";

type Title = "coach" | "therapist";

const TITLE: Record<Title, string> = { coach: "Coach", therapist: "Therapist" };

function initials(name: string) {
  const words = name
    .replace(/\([^)]*\)/g, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const letters = words.length > 1 ? words[0][0] + words[words.length - 1][0] : (words[0] ?? "?").slice(0, 2);
  return letters.toUpperCase();
}

export function TeamList({
  clientId,
  clientName,
  team,
  choices,
}: {
  clientId: string;
  clientName: string;
  team: { userId: string; name: string; title: Title }[];
  choices: { userId: string; name: string; title: Title }[];
}) {
  const undo = useUndo();
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col gap-5">
      {team.length === 0 ? (
        <p className="text-sm text-muted">None assigned</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {team.map((c) => (
            <li key={c.userId} className="flex items-center gap-3">
              <span className="client-avatar client-avatar-small" aria-hidden>
                {initials(c.name)}
              </span>
              <p className="min-w-0 flex-1">{c.name}</p>
              <span className="status-label status-not-sent">{TITLE[c.title]}</span>
              <ConfirmButton
                label={`Remove ${c.name} from ${clientName}`}
                question={`Remove ${c.name} from ${clientName}?`}
                detail={`${c.name} will no longer see ${clientName}, their results, notes or the team’s conversation about them.`}
                confirm="Remove"
                onConfirm={async () => {
                  const outcome = await removeCoachClientNow(c.userId, clientId);
                  if (outcome?.error) return undo.say(outcome.error);
                  undo.done(`${c.name} removed from ${clientName}`, () => putCoachClientBack(c.userId, clientId));
                }}
              >
                <BinIcon />
              </ConfirmButton>
            </li>
          ))}
        </ul>
      )}
      {choices.length > 0 && (
        <form
          action={(form) =>
            start(async () => {
              const outcome = await assignCoachClient(String(form.get("userId") ?? ""), clientId);
              if (outcome?.error) undo.say(outcome.error);
            })
          }
          className="flex flex-wrap items-end gap-3"
        >
          <label className="flex min-w-0 flex-1 flex-col gap-1.5">
            <span className="sr-only">Coach or therapist</span>
            <select name="userId" required defaultValue="" className="field w-full">
              <option value="" disabled>
                Choose a coach or therapist…
              </option>
              {choices.map((p) => (
                <option key={p.userId} value={p.userId}>
                  {p.name}, {TITLE[p.title]}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="button-quiet !py-[0.6875rem]" disabled={pending}>
            {pending ? "Assigning…" : "Assign"}
          </button>
        </form>
      )}
    </div>
  );
}

export function JoinCohort({ clientId, cohorts }: { clientId: string; cohorts: { id: string; name: string }[] }) {
  const undo = useUndo();
  const [pending, start] = useTransition();
  if (cohorts.length === 0) return null;
  return (
    <form
      action={(form) =>
        start(async () => {
          const outcome = await joinCohort(clientId, String(form.get("cohortId") ?? ""));
          if (outcome?.error) undo.say(outcome.error);
        })
      }
      className="flex flex-wrap items-end gap-3"
    >
      <label className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="sr-only">Cohort</span>
        <select name="cohortId" required defaultValue="" className="field w-full">
          <option value="" disabled>
            Choose a cohort…
          </option>
          {cohorts.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" className="button-quiet !py-[0.6875rem]" disabled={pending}>
        {pending ? "Adding…" : "Add to cohort"}
      </button>
    </form>
  );
}
