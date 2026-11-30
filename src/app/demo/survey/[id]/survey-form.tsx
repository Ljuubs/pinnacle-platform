"use client";

// The plain survey: every question on one page, answered on the 1 to 5 scale.
// Autosave and resume come in build step 5.

import { useState, useTransition, type FormEvent } from "react";

import type { SurveySection } from "@/lib/server/assessments.ts";

import type { SubmitResult } from "../../actions.ts";

const SCALE = [1, 2, 3, 4, 5];

export function SurveyForm({
  sections,
  action,
}: {
  sections: SurveySection[];
  action: (form: FormData) => Promise<SubmitResult>;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const total = sections.reduce((n, s) => n + s.questions.length, 0);
  // Where each section's numbering starts, so questions number 1 to 70 throughout.
  const firstNumber = sections.map((_, i) => sections.slice(0, i).reduce((n, s) => n + s.questions.length, 0) + 1);

  // Submitted by hand rather than with <form action>, so a refused submission
  // keeps every answer on screen instead of clearing the form.
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError(null);
    startTransition(async () => {
      const result = await action(form);
      if (result?.error) setError(result.error);
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-12">
      <p className="text-sm text-pinnacle-gray-blue">
        {total} statements. For each, choose from 1 (strongly disagree) to 5 (strongly agree).
      </p>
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
              <fieldset key={q.code} className="flex flex-col gap-3">
                <legend className="mb-3">
                  <span className="mr-2 text-pinnacle-gray-blue">{number}.</span>
                  {section.needsStem && "… "}
                  {q.text}
                </legend>
                <div className="flex gap-2">
                  {SCALE.map((value) => (
                    <label key={value} className="cursor-pointer">
                      <input type="radio" name={q.code} value={value} required className="peer sr-only" />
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
