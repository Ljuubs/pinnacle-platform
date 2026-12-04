"use client";

// The undo bar at the foot of every team page (Mike, 4 Dec 2026).
//
// Two kinds of change use it:
// - "later": the change waits 30 seconds before it happens, with Undo to
//   cancel it (withdrawing a released report). If the tab is closed in that
//   time, nothing happens, and the browser asks first.
// - "done": the change has happened; Undo puts things back as they were, for
//   30 seconds (removing someone from a cohort, closing a coach's report
//   sections, and the like).
//
// The bar lives in the team layout, so it stays while you move between pages.
// Only one change waits at a time: a new one finishes the one before it.

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useTransition } from "react";

type Outcome = { error?: string } | void | null;

type Entry = {
  key: number;
  message: string;
  /** "later": run when the time is up. */
  run?: () => Promise<Outcome>;
  /** Puts things back ("done"), or nothing for "later" (Undo just cancels). */
  undo?: () => Promise<Outcome>;
  /** "later": called if Undo cancels it, so the screen can show the item again. */
  cancelled?: () => void;
  endsAt: number;
};

type Undo = {
  /** The change has happened; offer Undo for 30 seconds. */
  done: (message: string, undo: () => Promise<Outcome>) => void;
  /** Do the change in 30 seconds unless Undo is pressed. */
  later: (message: string, run: () => Promise<Outcome>, cancelled?: () => void) => void;
  /** A short note in the bar, such as why a change could not be made. */
  say: (message: string) => void;
};

export const UNDO_SECONDS = 30;

const UndoContext = createContext<Undo | null>(null);

export function useUndo(): Undo {
  const undo = useContext(UndoContext);
  if (!undo) throw new Error("useUndo needs the team layout's UndoProvider.");
  return undo;
}

export function UndoProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [entry, setEntry] = useState<Entry | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [pending, startTransition] = useTransition();
  const current = useRef<Entry | null>(null);
  const counter = useRef(0);

  const show = (outcome: Outcome) => {
    if (outcome && outcome.error) setNote(outcome.error);
    router.refresh();
  };

  // Runs a waiting change now (its time is up, or another change replaced it).
  const finish = useCallback((e: Entry) => {
    if (current.current?.key === e.key) {
      current.current = null;
      setEntry(null);
    }
    if (e.run) {
      const run = e.run;
      startTransition(async () => show(await run()));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const begin = useCallback(
    (next: Omit<Entry, "key" | "endsAt">) => {
      const previous = current.current;
      if (previous) finish(previous);
      const e = { ...next, key: ++counter.current, endsAt: Date.now() + UNDO_SECONDS * 1000 };
      current.current = e;
      setNote(null);
      setNow(Date.now());
      setEntry(e);
    },
    [finish],
  );

  const done = useCallback(
    (message: string, undo: () => Promise<Outcome>) => {
      begin({ message, undo });
      router.refresh();
    },
    [begin, router],
  );
  const later = useCallback(
    (message: string, run: () => Promise<Outcome>, cancelled?: () => void) => begin({ message, run, cancelled }),
    [begin],
  );
  const say = useCallback((message: string) => setNote(message), []);
  const stable = useMemo<Undo>(() => ({ done, later, say }), [done, later, say]);

  // The countdown.
  useEffect(() => {
    if (!entry) return;
    const tick = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= entry.endsAt) finish(entry);
    }, 250);
    return () => clearInterval(tick);
  }, [entry, finish]);

  // A change still waiting to happen: the browser asks before the tab closes.
  useEffect(() => {
    if (!entry?.run) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [entry]);

  // A note after an undo or a failure fades after a few seconds.
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), 6000);
    return () => clearTimeout(t);
  }, [note]);

  const pressUndo = () => {
    const e = current.current;
    if (!e) return;
    current.current = null;
    setEntry(null);
    if (e.undo) {
      const undo = e.undo;
      startTransition(async () => {
        const outcome = await undo();
        if (outcome && outcome.error) setNote(outcome.error);
        else setNote("Undone.");
        router.refresh();
      });
    } else {
      e.cancelled?.();
      setNote("Cancelled. Nothing was changed.");
    }
  };

  const left = entry ? Math.max(0, Math.ceil((entry.endsAt - now) / 1000)) : 0;

  return (
    <UndoContext.Provider value={stable}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex justify-center p-4 sm:p-6">
        {entry ? (
          <div className="undo-bar pointer-events-auto">
            <span>
              {entry.message}
              {entry.run && <span className="text-white/60"> in {left} s</span>}
            </span>
            <button type="button" onClick={pressUndo} className="undo-button">
              <UndoArrow />
              Undo
            </button>
            {entry.run && (
              <button type="button" onClick={() => finish(entry)} className="undo-button text-white/70">
                Do it now
              </button>
            )}
          </div>
        ) : note || pending ? (
          <div className="undo-bar pointer-events-auto">
            <span>{pending ? "Working…" : note}</span>
          </div>
        ) : null}
      </div>
    </UndoContext.Provider>
  );
}

/** The curved "undo" arrow. */
export function UndoArrow({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      <path d="M7.5 4.5 3.5 8.5l4 4" />
      <path d="M4 8.5h8a4.5 4.5 0 0 1 0 9H9" />
    </svg>
  );
}

/** A bin icon, for removing or deleting. */
export function BinIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      <path d="M3.5 5.5h13M8 5.5V3.5h4v2M5 5.5l.8 11h8.4l.8-11M8.5 8.5v5.5M11.5 8.5v5.5" />
    </svg>
  );
}

/**
 * "Are you sure?" before a bin is pressed (Mike, 4 Dec 2026). A small dialog
 * in the page's own style, never the browser's grey box.
 */
export function ConfirmButton({
  label,
  question,
  detail,
  confirm,
  onConfirm,
  className = "icon-button",
  children,
}: {
  /** What the button does, read out by screen readers and shown on pointing. */
  label: string;
  question: string;
  detail?: string;
  /** The word on the button that goes ahead, such as "Remove". */
  confirm: string;
  onConfirm: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" aria-label={label} title={label} className={className} onClick={() => dialog.current?.showModal()}>
        {children}
      </button>
      <dialog ref={dialog} className="confirm-dialog" onClick={(e) => e.target === dialog.current && dialog.current?.close()}>
        <form method="dialog" className="flex flex-col gap-5">
          <p className="heading-3">{question}</p>
          {detail && <p className="text-sm text-muted">{detail}</p>}
          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              className="button"
              onClick={() => {
                dialog.current?.close();
                onConfirm();
              }}
            >
              {confirm}
            </button>
            <button type="submit" className="button-quiet" autoFocus>
              Cancel
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
