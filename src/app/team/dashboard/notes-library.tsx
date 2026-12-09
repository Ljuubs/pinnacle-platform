"use client";

// The notes on a client: a library that stays usable however many notes
// there are (Mike, 8 Dec 2026). Every note has a subject. The list shows
// subjects, newest first, six to a page; search and the author tags narrow
// it, and a note opens where it stands to be read in full.

import { useActionState, useMemo, useState } from "react";

import { notesPage } from "@/lib/team/caseload.ts";
import type { Note } from "@/lib/server/team.ts";

import { saveNote } from "./actions.ts";
import { FullWhen, When } from "./when.tsx";

const initials = (name: string) => {
  const w = name.replace(/\(.*?\)/g, "").trim().split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] ?? "?") + (w.length > 1 ? w[w.length - 1][0] : "")).toUpperCase();
};

const ROLE = { admin: "Admin", coach: "Coach", therapist: "Therapist" } as const;

function Chevron({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={`h-4 w-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}>
      <path d="M5 8l5 5 5-5" />
    </svg>
  );
}

export function NotesLibrary({
  notes,
  clientId,
  viewerId,
  first,
  seenBy,
  back,
}: {
  notes: Note[];
  clientId: string;
  viewerId: string;
  first: string;
  /** Who else reads notes on this client, for the labels under the form. */
  seenBy: string[];
  back: string;
}) {
  const [query, setQuery] = useState("");
  const [author, setAuthor] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [openId, setOpenId] = useState<string | null>(notes[0]?.id ?? null);
  const [writing, setWriting] = useState(false);
  const [result, save, pending] = useActionState(saveNote, null);

  // Once saved, close the form and open the new note (the newest, at the top).
  // Adjusted while rendering, as React advises, rather than in an effect.
  const [seenResult, setSeenResult] = useState(result);
  if (result !== seenResult) {
    setSeenResult(result);
    if (result?.done) {
      setWriting(false);
      setQuery("");
      setAuthor(null);
      setPage(0);
    }
  }
  const newest = notes[0]?.id ?? null;
  const [seenNewest, setSeenNewest] = useState(newest);
  if (newest !== seenNewest) {
    setSeenNewest(newest);
    setOpenId(newest);
  }

  const authors = useMemo(() => {
    const seen = new Map<string, { name: string; count: number }>();
    for (const n of notes) {
      const key = n.authorId ?? n.authorName;
      const entry = seen.get(key) ?? { name: n.authorName, count: 0 };
      entry.count += 1;
      seen.set(key, entry);
    }
    return [...seen.entries()];
  }, [notes]);

  const { shown, slice, page: current, pages } = notesPage(notes, query, author, page);
  const name = (n: Note) => (n.authorId === viewerId ? "You" : n.authorName);
  const from = current * 6;

  const chip = (key: string | null, label: string, count: number) => {
    const on = author === key;
    return (
      <button
        key={key ?? "all"}
        type="button"
        onClick={() => {
          setAuthor(key);
          setPage(0);
        }}
        aria-pressed={on}
        className={`status-label !px-2.5 !py-1 !text-[0.8125rem] cursor-pointer ${on ? "status-completed" : "status-not-sent hover:!border-ink hover:!text-ink"}`}
      >
        {label} <span className="ml-1.5 opacity-70">{count}</span>
      </button>
    );
  };

  return (
    <section id="notes">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h2 className="heading-2 flex items-center gap-3">
          Notes
          <span className="tag !font-sans !text-[0.8125rem]">{notes.length}</span>
        </h2>
        {!writing && (
          <button type="button" className="button gap-2" onClick={() => setWriting(true)}>
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden className="h-4 w-4">
              <path d="M10 4v12M4 10h12" />
            </svg>
            New note
          </button>
        )}
      </div>

      {writing && (
        <form action={save} className="client-panel mb-5 bg-panel p-6 sm:p-7">
          <input type="hidden" name="clientId" value={clientId} />
          <input type="hidden" name="back" value={back} />
          <label htmlFor="note-subject" className="eyebrow mb-3 block">
            Subject
          </label>
          <input id="note-subject" name="subject" required maxLength={200} autoComplete="off" className="field mb-5 w-full" placeholder="For example, Coaching session 7" />
          <label htmlFor="note-text" className="eyebrow mb-3 block">
            Note
          </label>
          <textarea id="note-text" name="body" required rows={5} maxLength={20000} className="field w-full resize-y" placeholder={`Write a note about ${first}`} />
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              <span className="status-label status-sent">Seen by Admins</span>
              {seenBy.map((n) => (
                <span key={n} className="status-label status-sent">
                  Seen by {n}
                </span>
              ))}
              <span className="status-label status-not-sent">Cannot be changed once saved</span>
            </div>
            <div className="flex gap-3">
              <button type="button" className="button-quiet" onClick={() => setWriting(false)}>
                Cancel
              </button>
              <button type="submit" className="button" disabled={pending}>
                {pending ? "Saving…" : "Save note"}
              </button>
            </div>
          </div>
          {result?.error && (
            <p role="alert" className="mt-4 text-sm">
              {result.error}
            </p>
          )}
        </form>
      )}

      <div className="client-panel bg-panel">
        {notes.length > 0 && (
          <div className="flex flex-col gap-4 border-b border-ink/10 px-6 py-5 sm:px-7">
            <label htmlFor="note-search" className="sr-only">
              Search notes
            </label>
            <div className="relative">
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted">
                <circle cx="9" cy="9" r="5.5" />
                <path d="M13 13l3.5 3.5" />
              </svg>
              <input
                id="note-search"
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(0);
                }}
                placeholder="Search subjects and notes"
                className="field w-full !pl-10"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {chip(null, "All", notes.length)}
              {authors.map(([key, a]) => chip(key, key === viewerId ? "You" : a.name, a.count))}
            </div>
          </div>
        )}

        {notes.length === 0 ? (
          <p className="px-6 py-10 text-center sm:px-7">No notes on {first} yet.</p>
        ) : slice.length === 0 ? (
          <p className="px-6 py-10 text-center sm:px-7">No notes match.</p>
        ) : (
          <ol>
            {slice.map((n) => {
              const open = openId === n.id;
              return (
                <li key={n.id} className={`border-t border-ink/10 first:border-t-0 ${open ? "shadow-[inset_3px_0_0_var(--pinnacle-violet)]" : ""}`}>
                  <button
                    type="button"
                    onClick={() => setOpenId(open ? null : n.id)}
                    aria-expanded={open}
                    className="flex w-full cursor-pointer items-center gap-4 px-6 py-4 text-left transition-colors hover:bg-canvas/60 sm:px-7"
                  >
                    <span className="hidden w-16 shrink-0 text-xs leading-tight text-muted sm:block">
                      <When iso={n.at} time={false} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="mb-1 block text-xs text-muted sm:hidden">
                        <When iso={n.at} time={false} /> · {name(n)}
                      </span>
                      <span className="block font-medium sm:truncate">{n.subject}</span>
                      {!open && <span className="mt-0.5 block truncate text-sm text-muted">{n.body}</span>}
                    </span>
                    <span className="hidden sm:inline-flex">
                      <span className={`status-label ${n.authorId === viewerId ? "status-sent" : "status-not-sent"}`}>{name(n)}</span>
                    </span>
                    <Chevron open={open} />
                  </button>
                  {open && (
                    <div className="px-6 pb-6 sm:px-7 sm:pl-[6.75rem]">
                      <div className="mb-4 flex items-center gap-3">
                        <span className="client-avatar client-avatar-small" aria-hidden>
                          {initials(n.authorName)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm">{name(n)}</p>
                          <p className="text-xs text-muted">
                            <FullWhen iso={n.at} />
                          </p>
                        </div>
                        <span className="status-label status-not-sent">{ROLE[n.authorTitle]}</span>
                      </div>
                      <p className="max-w-[70ch] whitespace-pre-line leading-relaxed">{n.body}</p>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}

        {notes.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-ink/10 px-6 py-4 sm:px-7">
            <p className="text-sm">
              {shown.length === 0 ? "0" : `${from + 1}–${from + slice.length}`} of {shown.length}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="button-quiet !min-h-0 !px-3 !py-1.5 text-sm disabled:cursor-default disabled:opacity-35" disabled={current === 0} onClick={() => setPage(current - 1)}>
                Newer
              </button>
              {Array.from({ length: pages }, (_, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setPage(i)}
                  aria-current={i === current ? "page" : undefined}
                  aria-label={`Page ${i + 1}`}
                  className={`grid h-8 w-8 cursor-pointer place-items-center text-sm ${i === current ? "bg-pinnacle-black text-pinnacle-light" : "border border-ink/20 hover:border-ink"}`}
                >
                  {i + 1}
                </button>
              ))}
              <button type="button" className="button-quiet !min-h-0 !px-3 !py-1.5 text-sm disabled:cursor-default disabled:opacity-35" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>
                Older
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
