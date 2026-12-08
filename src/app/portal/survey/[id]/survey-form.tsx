"use client";

// The survey: one statement at a time, answered on the 1 to 5 scale.
//
// Choosing an answer saves it and moves on to the next statement. "Previous"
// goes back; the number keys 1 to 5 also answer. Clients never see which
// section or domain a statement belongs to.
//
// Autosave: each answer is saved shortly after it is chosen (changes made in
// quick succession go together). If a save fails, the answers are kept and
// tried again, and the page says so. Resume: answers already saved are kept,
// and the survey opens at the first statement not yet answered.
//
// The answer buttons stay on one fixed line from statement to statement: the
// space above them is sized for the longest statement.
//
// Every statement stays in the form (only the current one is shown), so
// submitting sends every answer and nothing depends on the last autosave.

import { useCallback, useEffect, useRef, useState, useTransition, type FormEvent } from "react";

import { resumeAt } from "@/lib/campaigns/status.ts";

import type { SaveResult, SubmitResult } from "../../actions.ts";

/** A statement as the client sees it: no section or domain. */
export interface Statement {
  code: string;
  text: string;
  /** A sentence ending whose opening wording is still to be confirmed. */
  needsStem: boolean;
}

const SCALE = [1, 2, 3, 4, 5];
/** Only the end labels are confirmed (see docs/HANDOVER.md, Open items). */
const SCALE_LABEL: Record<number, string> = {
  1: "Strongly disagree",
  5: "Strongly agree",
};
const SAVE_DELAY_MS = 600;
const RETRY_DELAY_MS = 5000;
const ADVANCE_DELAY_MS = 320;

type SaveState = "idle" | "saving" | "saved" | "retrying";

export function SurveyForm({
  statements,
  saved,
  action,
  save,
}: {
  statements: Statement[];
  saved: Record<string, number>;
  action: (form: FormData) => Promise<SubmitResult>;
  save: (answers: Record<string, number>) => Promise<SaveResult>;
}) {
  const codes = statements.map((s) => s.code);
  const total = codes.length;
  const [answers, setAnswers] = useState<Record<string, number>>(saved);
  const [resuming] = useState(() => Object.keys(saved).length > 0);
  // Resume: open at the first statement not yet answered.
  const [index, setIndex] = useState(() => Math.max(0, codes.indexOf(resumeAt(codes, saved) ?? "")));
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const unsaved = useRef<Record<string, number>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const advance = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saving = useRef(false);
  // The save step, kept in a ref so timers always call the latest one.
  const flushRef = useRef<() => void>(() => {});

  const answered = codes.filter((c) => c in answers).length;
  const current = statements[index];
  const isLast = index === total - 1;
  const firstUnanswered = codes.findIndex((c) => !(c in answers));

  const flush = useCallback(async () => {
    timer.current = null;
    if (saving.current) {
      timer.current = setTimeout(() => flushRef.current(), SAVE_DELAY_MS);
      return;
    }
    const batch = unsaved.current;
    if (Object.keys(batch).length === 0) return;
    unsaved.current = {};
    saving.current = true;
    setSaveState("saving");
    let ok = false;
    try {
      ok = (await save(batch)).ok;
    } catch {
      ok = false;
    }
    saving.current = false;
    if (ok) {
      setSaveState(Object.keys(unsaved.current).length ? "saving" : "saved");
    } else {
      // Keep them, newer choices first, and try again shortly.
      unsaved.current = { ...batch, ...unsaved.current };
      setSaveState("retrying");
      if (!timer.current) timer.current = setTimeout(() => flushRef.current(), RETRY_DELAY_MS);
    }
  }, [save]);
  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);

  const go = useCallback(
    (to: number) => {
      if (advance.current) clearTimeout(advance.current);
      setIndex(Math.min(total - 1, Math.max(0, to)));
    },
    [total],
  );

  const choose = useCallback(
    (code: string, value: number) => {
      setAnswers((a) => ({ ...a, [code]: value }));
      unsaved.current = { ...unsaved.current, [code]: value };
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => flushRef.current(), SAVE_DELAY_MS);
      // Move on to the next statement, after a moment to see the choice.
      const at = codes.indexOf(code);
      if (at < total - 1) {
        if (advance.current) clearTimeout(advance.current);
        advance.current = setTimeout(() => setIndex(at + 1), ADVANCE_DELAY_MS);
      }
    },
    [codes, total],
  );

  // The number keys 1 to 5 answer the statement on screen.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const value = Number(event.key);
      if (SCALE.includes(value) && current) choose(current.code, value);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [choose, current]);

  // Warn before leaving while an answer is still waiting to be saved.
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (Object.keys(unsaved.current).length > 0 || saving.current) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  // Submitted by hand rather than with <form action>, so a refused submission
  // keeps every answer on screen instead of clearing the form.
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (firstUnanswered !== -1) {
      setError(
        `${total - answered} ${total - answered === 1 ? "statement still needs" : "statements still need"} an answer.`,
      );
      go(firstUnanswered);
      return;
    }
    const form = new FormData(event.currentTarget);
    if (timer.current) clearTimeout(timer.current);
    setError(null);
    startTransition(async () => {
      const result = await action(form);
      if (result?.error) setError(result.error);
    });
  }

  const status = {
    idle: resuming ? "Your earlier answers are kept" : "Answers are saved as you go",
    saving: "Saving…",
    saved: "Saved automatically",
    retrying: "Not saved yet: trying again. Please check your connection.",
  }[saveState];

  return (
    <form onSubmit={onSubmit} noValidate className="relative flex flex-1 flex-col">
      <div className="px-5 sm:px-10 md:px-[4.5rem]" aria-live="polite">
        <div className="relative h-0.5 bg-ink/15">
          <div
            className="absolute inset-y-0 left-0 bg-pinnacle-violet transition-[width] duration-300"
            style={{ width: `${(answered / total) * 100}%` }}
          />
          <span
            aria-hidden
            className="marker absolute -top-[5px] -ml-1.5 !h-3 !w-3 bg-canvas transition-[left] duration-300"
            style={{ left: `${(answered / total) * 100}%` }}
          />
        </div>
        <div className="mt-4 flex justify-between text-xs text-muted">
          <span className={saveState === "retrying" ? "text-ink" : ""}>{status}</span>
          <span>
            {answered} of {total} answered
          </span>
        </div>
      </div>

      <div className="flex flex-1 flex-col px-5 pb-10 pt-14 sm:px-10 md:pl-[11.5rem] md:pr-[4.5rem] md:pt-24">
        <div className="w-full max-w-[56rem]">
          {/* Every statement sits in the same grid cell, so the cell is as
              tall as the longest statement and the answer buttons (pushed to
              the bottom of each) stay on one fixed line, whatever the length
              of the statement on screen (Ori's suggestion, 8 Dec 2026). The
              others are invisible: kept for the layout and the form, but not
              seen, read out or reached with the Tab key. */}
          <div className="grid">
            {statements.map((s, i) => (
              <fieldset
                key={s.code}
                id={`statement-${s.code}`}
                className={`relative col-start-1 row-start-1 flex min-w-0 flex-col ${i === index ? "" : "invisible"}`}
              >
                {/* Only the words arrive with a fade; the buttons never move. */}
                <legend className="contents">
                  <span
                    className={`${i === index ? "fade-in" : ""} mb-6 block font-display text-lg text-pinnacle-violet md:absolute md:-left-[4.25rem] md:top-3 md:mb-0`}
                  >
                    {i + 1}
                  </span>
                  <span
                    className={`${i === index ? "fade-in" : ""} heading-1 block !text-[1.875rem] sm:!text-[2.5rem] md:!text-[3.125rem]`}
                  >
                    {s.needsStem && "… "}
                    {s.text}
                  </span>
                </legend>
                {s.needsStem && (
                  <p className="mt-4 text-sm text-muted">
                    This statement completes an opening phrase whose wording is still to be confirmed.
                  </p>
                )}
                <div className="mt-auto grid grid-cols-5 gap-2 pt-12 sm:gap-2.5 md:pt-[4.5rem]">
                  {SCALE.map((value) => (
                    <label key={value} className="cursor-pointer">
                      <input
                        type="radio"
                        name={s.code}
                        value={value}
                        checked={answers[s.code] === value}
                        onChange={() => choose(s.code, value)}
                        className="peer sr-only"
                      />
                      <span className="flex min-h-20 flex-col justify-between border border-ink/20 p-3 transition-colors hover:border-ink/60 peer-checked:border-ink peer-checked:bg-ink peer-checked:text-canvas peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-pinnacle-violet sm:min-h-[6.75rem] sm:px-5 sm:pb-5 sm:pt-4">
                        <span className="font-display text-xl sm:text-[1.625rem]">{value}</span>
                        <span className="hidden text-xs opacity-60 sm:block">{SCALE_LABEL[value] ?? ""}</span>
                      </span>
                    </label>
                  ))}
                </div>
                <div className="mt-3 flex justify-between text-xs text-muted sm:hidden">
                  <span>{SCALE_LABEL[1]}</span>
                  <span>{SCALE_LABEL[5]}</span>
                </div>
              </fieldset>
            ))}
          </div>

          {error && (
            <p role="alert" className="notice mt-10">
              {error}
            </p>
          )}

          <div className="mt-14 flex items-center justify-between gap-4 text-sm md:mt-24">
            <button
              type="button"
              onClick={() => go(index - 1)}
              disabled={index === 0}
              className="text-muted transition-colors hover:text-ink disabled:invisible"
            >
              ← Previous
            </button>
            {isLast ? (
              <button type="submit" disabled={pending} className="button">
                {pending ? "Submitting…" : "Submit answers"}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => go(index + 1)}
                disabled={!(current.code in answers)}
                className="border-b border-ink pb-0.5 transition-opacity disabled:border-transparent disabled:opacity-30"
              >
                Next →
              </button>
            )}
          </div>
          {isLast && firstUnanswered !== -1 && !error && (
            <p className="mt-6 text-right text-xs text-muted">
              {total - answered} {total - answered === 1 ? "statement is" : "statements are"} still unanswered.{" "}
              <button type="button" onClick={() => go(firstUnanswered)} className="link">
                Go to the first
              </button>
            </p>
          )}
        </div>
      </div>
    </form>
  );
}
