"use client";

// The survey: every statement on one page, answered on the 1 to 5 scale.
//
// Autosave: each answer is saved shortly after it is chosen (changes made in
// quick succession go together). If a save fails, the answers are kept and
// tried again, and the page says so. Resume: answers already saved are shown
// ticked, and the page opens at the first statement not yet answered.

import { useCallback, useEffect, useRef, useState, useTransition, type FormEvent } from "react";

import { resumeAt } from "@/lib/campaigns/status.ts";
import type { SurveySection } from "@/lib/server/assessments.ts";

import type { SaveResult, SubmitResult } from "../../actions.ts";

const SCALE = [1, 2, 3, 4, 5];
const SAVE_DELAY_MS = 600;
const RETRY_DELAY_MS = 5000;

type SaveState = "idle" | "saving" | "saved" | "retrying";

export function SurveyForm({
  sections,
  saved,
  action,
  save,
}: {
  sections: SurveySection[];
  saved: Record<string, number>;
  action: (form: FormData) => Promise<SubmitResult>;
  save: (answers: Record<string, number>) => Promise<SaveResult>;
}) {
  const [answers, setAnswers] = useState<Record<string, number>>(saved);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const unsaved = useRef<Record<string, number>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saving = useRef(false);
  // The save step, kept in a ref so timers always call the latest one.
  const flushRef = useRef<() => void>(() => {});

  const codes = sections.flatMap((s) => s.questions.map((q) => q.code));
  const total = codes.length;
  const answered = codes.filter((c) => c in answers).length;
  const [resuming] = useState(() => Object.keys(saved).length > 0);
  // Where each section's numbering starts, so questions number 1 to 70 throughout.
  const firstNumber = sections.map((_, i) => sections.slice(0, i).reduce((n, s) => n + s.questions.length, 0) + 1);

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

  function choose(code: string, value: number) {
    setAnswers((a) => ({ ...a, [code]: value }));
    unsaved.current = { ...unsaved.current, [code]: value };
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => flushRef.current(), SAVE_DELAY_MS);
  }

  // Resume: open at the first statement not yet answered.
  useEffect(() => {
    if (!resuming) return;
    const code = resumeAt(codes, saved);
    if (code) document.getElementById(`statement-${code}`)?.scrollIntoView({ block: "center" });
    // Only on first load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Warn before leaving while an answer is still waiting to be saved.
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (Object.keys(unsaved.current).length > 0 || saving.current) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  // Submitted by hand rather than with <form action>, so a refused submission
  // keeps every answer on screen instead of clearing the form. Submitting
  // sends every answer, so nothing depends on the last autosave.
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (timer.current) clearTimeout(timer.current);
    setError(null);
    startTransition(async () => {
      const result = await action(form);
      if (result?.error) setError(result.error);
    });
  }

  const status = {
    idle: "",
    saving: "Saving…",
    saved: "All answers saved",
    retrying: "Not saved yet: trying again. Please check your connection.",
  }[saveState];

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-12">
      <div className="flex flex-col gap-2 text-sm text-pinnacle-gray-blue">
        <p>
          {total} statements. For each, choose from 1 (strongly disagree) to 5 (strongly agree). Your answers are saved
          as you go, so you can stop and return to this page at any time.
        </p>
        {resuming && (
          <p className="border-l-2 border-pinnacle-violet pl-3 text-pinnacle-light">
            Welcome back. Your earlier answers are kept, and the page has opened at the next statement.
          </p>
        )}
      </div>
      <div
        className="sticky top-0 z-10 -mx-5 flex flex-wrap items-baseline justify-between gap-2 border-b border-pinnacle-gray-blue/40 bg-pinnacle-black px-5 py-3 text-sm sm:-mx-8 sm:px-8"
        aria-live="polite"
      >
        <span>
          {answered} of {total} answered
        </span>
        <span className={saveState === "retrying" ? "text-pinnacle-light" : "text-pinnacle-gray-blue"}>{status}</span>
      </div>
      {sections.map((section, sectionIndex) => (
        <section key={section.name} className="flex flex-col gap-8">
          <h2 className="border-b border-pinnacle-gray-blue/40 pb-2 text-2xl font-light">{section.name}</h2>
          {section.needsStem && (
            <p className="text-sm text-pinnacle-gray-blue">
              These statements complete an opening phrase whose wording is still to be confirmed.
            </p>
          )}
          {section.questions.map((q, i) => {
            const number = firstNumber[sectionIndex] + i;
            return (
              <fieldset key={q.code} id={`statement-${q.code}`} className="flex scroll-mt-24 flex-col gap-3">
                <legend className="mb-3">
                  <span className="mr-2 text-pinnacle-gray-blue">{number}.</span>
                  {section.needsStem && "… "}
                  {q.text}
                </legend>
                <div className="flex gap-2">
                  {SCALE.map((value) => (
                    <label key={value} className="cursor-pointer">
                      <input
                        type="radio"
                        name={q.code}
                        value={value}
                        required
                        checked={answers[q.code] === value}
                        onChange={() => choose(q.code, value)}
                        className="peer sr-only"
                      />
                      <span className="flex h-10 w-10 items-center justify-center rounded-full border border-pinnacle-gray-blue/60 peer-checked:border-pinnacle-violet peer-checked:bg-pinnacle-violet peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-pinnacle-light">
                        {value}
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
            );
          })}
        </section>
      ))}
      {error && (
        <p role="alert" className="border-l-2 border-pinnacle-violet pl-3">
          {error}
        </p>
      )}
      <button type="submit" disabled={pending} className="self-start rounded bg-pinnacle-violet px-6 py-3 text-white disabled:opacity-60">
        {pending ? "Submitting…" : "Submit answers"}
      </button>
    </form>
  );
}
