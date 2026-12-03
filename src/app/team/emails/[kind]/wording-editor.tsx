"use client";

// Editing one email's wording, with the email shown beside the form as it
// will arrive (a sample person fills the placeholders) while you type.
// The server checks the wording again before saving it.

import { useActionState, useRef, useState } from "react";

import {
  checkWording,
  PLACEHOLDERS,
  sampleEmail,
  WORDING_LIMITS,
  type Wording,
  type WordingKind,
} from "@/lib/email/templates.ts";

import { saveEmailWording } from "../../actions.ts";

type Field = keyof Wording;

const LABELS: { field: Field; label: string; hint?: string; rows?: number }[] = [
  { field: "subject", label: "Subject" },
  {
    field: "body",
    label: "Message",
    hint: "Leave a blank line between paragraphs.",
    rows: 11,
  },
  { field: "button", label: "Button" },
  {
    field: "note",
    label: "Small print",
    hint: "Optional. Shown in grey beneath the button.",
    rows: 3,
  },
  { field: "signOff", label: "Sign-off", rows: 2 },
];

export function WordingEditor({ kind, initial, siteUrl }: { kind: WordingKind; initial: Wording; siteUrl: string }) {
  const [wording, setWording] = useState<Wording>(initial);
  // When the saved wording changes (saved here, or restored), start from it.
  const [base, setBase] = useState(initial);
  if (JSON.stringify(base) !== JSON.stringify(initial)) {
    setBase(initial);
    setWording(initial);
  }
  const [programme, setProgramme] = useState<"pre" | "post">("pre");
  const [result, run, pending] = useActionState(saveEmailWording, null);
  const last = useRef<{
    field: Field;
    el: HTMLInputElement | HTMLTextAreaElement;
  } | null>(null);

  const problems = checkWording(kind, wording);
  const email = sampleEmail(kind, wording, siteUrl, programme);
  const placeholders = PLACEHOLDERS.filter((p) => p.kinds.includes(kind));
  const changed = (Object.keys(initial) as Field[]).some((f) => initial[f] !== wording[f]);
  const usesProgramme = placeholders.some((p) => p.tag === "{pre-program}");

  function insert(tag: string) {
    const target = last.current ?? null;
    const field: Field = target?.field ?? "body";
    const el = target?.el;
    const value = wording[field];
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    setWording({
      ...wording,
      [field]: value.slice(0, start) + tag + value.slice(end),
    });
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      el.setSelectionRange(start + tag.length, start + tag.length);
    });
  }

  return (
    <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <form action={run} className="flex flex-col gap-6">
        <input type="hidden" name="kind" value={kind} />
        {LABELS.map(({ field, label, hint, rows }) => {
          const common = {
            name: field,
            value: wording[field],
            maxLength: WORDING_LIMITS[field],
            onFocus: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) =>
              (last.current = { field, el: e.currentTarget }),
            onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
              setWording({ ...wording, [field]: e.currentTarget.value }),
            className: "field w-full text-sm leading-relaxed",
          };
          return (
            <label key={field} className="flex flex-col gap-2">
              <span className="eyebrow">{label}</span>
              {rows ? <textarea rows={rows} {...common} /> : <input type="text" {...common} />}
              {hint && <span className="text-xs text-muted">{hint}</span>}
            </label>
          );
        })}

        {problems.length > 0 && (
          <ul role="alert" className="notice flex flex-col gap-1 text-sm">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap items-center gap-4">
          <button type="submit" disabled={pending || problems.length > 0 || !changed} className="button">
            {pending ? "Saving…" : "Save wording"}
          </button>
          {changed && (
            <button type="button" onClick={() => setWording(initial)} className="text-sm text-muted link">
              Undo my changes
            </button>
          )}
          {result?.error && (
            <p role="alert" className="text-sm">
              {result.error}
            </p>
          )}
          {result?.done && !changed && (
            <p role="status" className="text-sm text-muted">
              {result.done}
            </p>
          )}
        </div>
      </form>

      <aside className="flex flex-col gap-8 lg:sticky lg:top-8 lg:self-start">
        <div>
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
            <p className="eyebrow">Preview</p>
            {usesProgramme && (
              <div className="flex gap-3 text-xs" role="group" aria-label="Show the preview for">
                {(["pre", "post"] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setProgramme(p)}
                    aria-pressed={programme === p}
                    className={programme === p ? "text-ink underline underline-offset-4" : "text-muted hover:text-ink"}
                  >
                    {p === "pre" ? "Pre-program" : "Post-program"}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="border border-ink/15 bg-panel">
            <p className="border-b border-ink/10 px-5 py-3 text-sm">
              <span className="text-muted">Subject </span>
              <span className="font-bold">{email.subject}</span>
            </p>
            {/* The email's own HTML, built from escaped text by renderEmail. */}
            <div className="px-5 py-5" dangerouslySetInnerHTML={{ __html: email.html }} />
          </div>
          <p className="mt-2 text-xs text-muted">Shown with an invented person and a due date of 11 January 2027.</p>
        </div>

        <div>
          <p className="eyebrow mb-3">Placeholders</p>
          <p className="mb-3 text-xs text-muted">Filled in for each email. Click one to add it where your cursor is.</p>
          <ul className="flex flex-col gap-3 text-sm">
            {placeholders.map((p) => (
              <li key={p.tag}>
                <button
                  type="button"
                  onClick={() => insert(p.tag)}
                  className="button-quiet px-2 py-0.5 text-xs"
                >
                  {p.tag}
                </button>
                <span className="mt-1 block text-xs text-muted">{p.meaning}</span>
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}
