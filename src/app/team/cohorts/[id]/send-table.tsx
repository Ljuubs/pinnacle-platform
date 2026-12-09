"use client";

// The cohort's client table, with a tick box on each row for sending a
// campaign to chosen clients (Mike, 6 Dec 2026): tick some or all, then
// "Send pre-program assessment to 3 clients". If any ticked client already
// has it, a dialog says they will get the reminder email instead; anyone who
// has completed it is left alone, and cannot be ticked once they have
// completed every campaign.

import { useRef, useState, useTransition } from "react";

import { sendToChosen, type FormResult } from "../../actions.ts";
import { useUndo } from "../../undo.tsx";

export type SendState = "not-sent" | "sent" | "completed";

export interface SendRow {
  clientId: string;
  name: string;
  /** Still in the cohort (former members show for their history only). */
  member: boolean;
  /** One per campaign, in the order of `campaigns`. */
  states: SendState[];
}

export interface SendCampaign {
  id: string;
  /** "Pre-program" or "Post-program". */
  label: string;
}

/** A list of names in a sentence: "A", "A and B", "A, B and C". */
function names(list: string[]): string {
  return list.length <= 1 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
}

const clients = (n: number) => `${n} ${n === 1 ? "client" : "clients"}`;

export function SendTable({
  cohortId,
  campaigns,
  rows,
  canSend,
  head,
  children,
}: {
  cohortId: string;
  campaigns: SendCampaign[];
  rows: SendRow[];
  /** Admins with at least one campaign set up. */
  canSend: boolean;
  /** The table's heading row, after the tick-box column. */
  head: React.ReactNode;
  /** One table row per entry of `rows`, in the same order, without the tick-box cell. */
  children: React.ReactNode[];
}) {
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [result, setResult] = useState<FormResult>(null);
  const [pending, startTransition] = useTransition();
  // Which campaign is being sent, so only its button shows "Sending…".
  const [sending, setSending] = useState<number | null>(null);
  const [asking, setAsking] = useState<{ campaign: number; again: string[]; done: string[]; fresh: number } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  const tickable = rows.filter((r) => r.member && r.states.some((s) => s !== "completed"));
  const allTicked = tickable.length > 0 && tickable.every((r) => ticked.has(r.clientId));

  const toggle = (id: string) =>
    setTicked((now) => {
      const next = new Set(now);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const send = (campaign: number) => {
    const form = new FormData();
    form.set("cohortId", cohortId);
    form.set("campaignId", campaigns[campaign].id);
    for (const id of ticked) form.append("clientId", id);
    setSending(campaign);
    startTransition(async () => {
      const outcome = await sendToChosen(null, form);
      setResult(outcome);
      if (!outcome?.error) setTicked(new Set());
    });
  };

  const ask = (campaign: number) => {
    const chosen = rows.filter((r) => ticked.has(r.clientId));
    const again = chosen.filter((r) => r.states[campaign] === "sent").map((r) => r.name);
    const done = chosen.filter((r) => r.states[campaign] === "completed").map((r) => r.name);
    if (again.length === 0 && done.length === 0) return send(campaign);
    setAsking({ campaign, again, done, fresh: chosen.length - again.length - done.length });
    dialog.current?.showModal();
  };

  const kind = asking ? campaigns[asking.campaign].label.toLowerCase() : "";

  return (
    <>
      <table className="stack-table mb-6 table">
        <thead>
          <tr>
            {canSend && (
              <th className="w-10 py-2 pr-0 font-normal">
                <input
                  type="checkbox"
                  aria-label="Select all clients"
                  title="Select all"
                  checked={allTicked}
                  disabled={tickable.length === 0}
                  onChange={() => setTicked(allTicked ? new Set() : new Set(tickable.map((r) => r.clientId)))}
                />
              </th>
            )}
            {head}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const finished = r.states.every((s) => s === "completed");
            return (
              <tr key={r.clientId} className="align-top">
                {canSend && (
                  <td className="tick-cell py-3 pr-0">
                    {r.member && (
                      <input
                        type="checkbox"
                        aria-label={`Select ${r.name}`}
                        title={finished ? `${r.name} has completed every assessment sent` : `Select ${r.name}`}
                        checked={ticked.has(r.clientId)}
                        disabled={finished}
                        onChange={() => toggle(r.clientId)}
                      />
                    )}
                  </td>
                )}
                {children[i]}
              </tr>
            );
          })}
        </tbody>
      </table>

      {canSend && ticked.size > 0 && (
        <div className="send-bar mb-6 flex flex-wrap items-center gap-3" role="region" aria-label="Send to the selected clients">
          <span className="mr-2 text-sm">{clients(ticked.size)} selected</span>
          {campaigns.map((k, i) =>
            pending && sending !== i ? null : (
              <button
                key={k.id}
                type="button"
                disabled={pending}
                aria-busy={pending}
                className={`${i === campaigns.length - 1 ? "button" : "button-quiet"} disabled:opacity-100`}
                onClick={() => ask(i)}
              >
                {pending ? "Sending…" : `Send ${k.label.toLowerCase()} assessment to ${clients(ticked.size)}`}
              </button>
            ),
          )}
          <button type="button" className="link text-sm" onClick={() => setTicked(new Set())}>
            Clear selection
          </button>
        </div>
      )}
      {result?.error && (
        <p role="alert" className="mb-6 notice text-sm">
          {result.error}
        </p>
      )}
      {result?.done && (
        <p role="status" className="mb-6 notice text-sm">
          {result.done}
        </p>
      )}

      <dialog ref={dialog} className="confirm-dialog" onClick={(e) => e.target === dialog.current && dialog.current?.close()}>
        {asking && (
          <form method="dialog" className="flex flex-col gap-5">
            <p className="heading-3">Some of these clients already have it</p>
            {asking.again.length > 0 && (
              <p className="text-sm">
                {names(asking.again)} {asking.again.length === 1 ? "was" : "were"} sent the {kind} assessment before. They will
                receive the reminder email instead
                {asking.fresh > 0 ? "; the others will receive it for the first time." : "."}
              </p>
            )}
            {asking.done.length > 0 && (
              <p className="text-sm">
                {names(asking.done)} {asking.done.length === 1 ? "has" : "have"} already completed it, so nothing is sent to
                them.
              </p>
            )}
            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                className="button"
                onClick={() => {
                  const k = asking.campaign;
                  dialog.current?.close();
                  send(k);
                }}
              >
                Send
              </button>
              <button type="submit" className="button-quiet" autoFocus>
                Go back
              </button>
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}

/**
 * Sends a campaign to every client in the cohort who has a login and has not
 * been sent it yet (audit, 9 Dec 2026). Emails cannot be called back, so it
 * waits 30 seconds with Undo first.
 */
export function SendRestButton({
  cohortId,
  campaignId,
  label,
  clientIds,
}: {
  cohortId: string;
  campaignId: string;
  /** "Pre-program" or "Post-program". */
  label: string;
  clientIds: string[];
}) {
  const undo = useUndo();
  const [waiting, setWaiting] = useState(false);
  const n = clientIds.length;
  return (
    <button
      type="button"
      className="button self-start"
      disabled={waiting}
      onClick={() => {
        setWaiting(true);
        undo.later(
          `Sending the ${label.toLowerCase()} assessment to ${clients(n)}`,
          async () => {
            const form = new FormData();
            form.set("cohortId", cohortId);
            form.set("campaignId", campaignId);
            for (const id of clientIds) form.append("clientId", id);
            const outcome = await sendToChosen(null, form);
            setWaiting(false);
            return outcome?.error ? { error: outcome.error } : null;
          },
          () => setWaiting(false),
        );
      }}
    >
      {waiting ? "Sending…" : `Send to ${clients(n)} not yet sent`}
    </button>
  );
}
