"use client";

// Writing or changing one email in the library: its name (for emails an
// Admin adds), subject and message, with the email shown beside the form as
// it will arrive (an invented person fills the merge tags) while you type.
// The server checks everything again before saving.

import Link from "next/link";
import { useActionState, useRef, useState } from "react";

import { cleanDoc, DocError, type Doc } from "@/lib/email/doc.ts";
import {
  checkTemplate,
  DATA_TAGS,
  sampleEmail,
  SUBJECT_LIMIT,
  type Context,
  type CustomTag,
  type Template,
} from "@/lib/email/templates.ts";

import { saveEmail } from "../../actions.ts";
import { RichText, type RichTextHandle } from "./rich-text.tsx";

export function EmailEditor({
  id,
  context,
  initialName,
  initial,
  siteUrl,
  custom,
}: {
  id: string;
  context: Context;
  initialName: string;
  initial: Template;
  siteUrl: string;
  custom: CustomTag[];
}) {
  const [name, setName] = useState(initialName);
  const [subject, setSubject] = useState(initial.subject);
  const [body, setBody] = useState<Doc>(initial.body);
  const [programme, setProgramme] = useState<"pre" | "post">("pre");
  const [changed, setChanged] = useState(false);
  const [result, run, pending] = useActionState(saveEmail, null);
  const [focus, setFocus] = useState<"subject" | "body">("body");
  const subjectRef = useRef<HTMLInputElement>(null);
  const editorRef = useRef<RichTextHandle>(null);

  let clean: Doc | null = null;
  let problems: string[];
  try {
    clean = cleanDoc(body);
    problems = checkTemplate(context, { subject, body: clean }, custom, context === "custom" ? name : undefined);
  } catch (error) {
    problems = [error instanceof DocError ? error.message : "The message could not be read."];
  }
  const email = clean ? sampleEmail(context, { subject, body: clean }, siteUrl, custom, programme) : null;

  const dataTags = DATA_TAGS.filter((d) => d.usableIn.includes(context));
  const usesProgramme = dataTags.some((d) => d.tag === "pre-program");

  function insert(tag: string) {
    setChanged(true);
    if (focus === "body") {
      editorRef.current?.insertTag(tag);
      return;
    }
    const el = subjectRef.current;
    const start = el?.selectionStart ?? subject.length;
    const end = el?.selectionEnd ?? subject.length;
    const text = `{${tag}}`;
    setSubject(subject.slice(0, start) + text + subject.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + text.length, start + text.length);
    });
  }

  return (
    <div className="grid gap-12 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <form action={run} className="flex min-w-0 flex-col gap-6" onSubmit={() => setChanged(false)}>
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="body" value={JSON.stringify(clean ?? body)} />
        {context === "custom" && (
          <label className="flex flex-col gap-2">
            <span className="eyebrow">Name in the library</span>
            <input
              name="name"
              value={name}
              maxLength={80}
              onChange={(e) => {
                setName(e.currentTarget.value);
                setChanged(true);
              }}
              placeholder="For example: Welcome to your immersion"
              className="field text-sm"
            />
          </label>
        )}
        <label className="flex flex-col gap-2">
          <span className="eyebrow">Subject</span>
          <input
            ref={subjectRef}
            name="subject"
            value={subject}
            maxLength={SUBJECT_LIMIT}
            onFocus={() => setFocus("subject")}
            onChange={(e) => {
              setSubject(e.currentTarget.value);
              setChanged(true);
            }}
            className="field text-sm"
          />
        </label>
        <div className="flex flex-col gap-2">
          <span className="eyebrow">Message</span>
          <RichText
            ref={editorRef}
            initial={initial.body}
            onFocus={() => setFocus("body")}
            onChange={(d) => {
              setBody(d);
              setChanged(true);
            }}
          />
          <span className="text-xs text-muted">
            Click a button in the message to change its button text and where it leads.
          </span>
        </div>

        {problems.length > 0 && changed && (
          <ul role="alert" className="notice flex flex-col gap-1 text-sm">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap items-center gap-4">
          <button
            type="submit"
            disabled={pending || problems.length > 0 || (!changed && id !== "new")}
            className="button"
          >
            {pending ? "Saving…" : id === "new" ? "Add to the library" : "Save"}
          </button>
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

      <aside className="flex min-w-0 flex-col gap-10 xl:sticky xl:top-8 xl:self-start">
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
          <div className="border border-ink/15 bg-white text-black">
            <p className="border-b border-black/10 px-5 py-3 text-sm">
              <span className="text-[#616b84]">Subject </span>
              <span className="font-bold">{email?.subject || "—"}</span>
            </p>
            {/* Built by the email builder from checked, escaped text: the same HTML the email carries. */}
            {email ? (
              <div className="px-5 py-5" dangerouslySetInnerHTML={{ __html: email.html }} />
            ) : (
              <p className="px-5 py-5 text-sm text-[#616b84]">Fix the message to see it.</p>
            )}
          </div>
          <p className="mt-2 text-xs text-muted">Shown with invented details: Avery Fairbrook, due 11 January 2027.</p>
        </div>

        <div>
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
            <p className="eyebrow">Merge tags</p>
            <Link href="/team/emails#merge-tags" className="text-xs text-muted link">
              Add or change merge tags
            </Link>
          </div>
          <p className="mb-4 text-xs text-muted">
            Filled in for each person. Click one to add it where your cursor is, in the subject or the message.
          </p>
          <ul className="flex flex-col gap-3 text-sm">
            {dataTags.map((d) => (
              <li key={d.tag}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => insert(d.tag)}
                  className="merge-tag-chip"
                >
                  {`{${d.tag}}`}
                </button>
                <span className="mt-1 block text-xs text-muted">{d.meaning}</span>
              </li>
            ))}
            {custom.map((c) => (
              <li key={c.name}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => insert(c.name)}
                  className="merge-tag-chip"
                >
                  {`{${c.name}}`}
                </button>
                <span className="mt-1 block text-xs text-muted">Your text: “{c.value}”</span>
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}
