"use client";

// The notes on a client (mock-up, 8 Dec 2026): a library that stays usable
// however many notes there are. Every note has a subject. The list shows
// subjects, newest first, six to a page; search and the author tags narrow
// it, and a note opens where it stands to be read in full.

import { useMemo, useState } from "react";

import type { Note } from "./data.ts";

const PAGE = 6;

const initials = (name: string) => {
  const w = name.trim().split(/\s+/);
  return (w[0][0] + w[w.length - 1][0]).toUpperCase();
};

function Chevron({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={`h-4 w-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}>
      <path d="M5 8l5 5 5-5" />
    </svg>
  );
}

export function NotesLibrary({ notes, canWrite, you, first }: { notes: Note[]; canWrite: boolean; you?: string; first: string }) {
  const [query, setQuery] = useState("");
  const [author, setAuthor] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [openId, setOpenId] = useState<number | null>(notes[0]?.id ?? null);
  const [writing, setWriting] = useState(false);

  const authors = useMemo(() => {
    const counts = new Map<string, number>();
    for (const n of notes) counts.set(n.author, (counts.get(n.author) ?? 0) + 1);
    return [...counts.entries()];
  }, [notes]);

  const shown = notes.filter((n) => {
    if (author && n.author !== author) return false;
    const q = query.trim().toLowerCase();
    return !q || `${n.subject} ${n.text} ${n.author}`.toLowerCase().includes(q);
  });
  const pages = Math.max(1, Math.ceil(shown.length / PAGE));
  const current = Math.min(page, pages - 1);
  const slice = shown.slice(current * PAGE, current * PAGE + PAGE);
  const name = (a: string) => (a === you ? "You" : a);

  const chip = (label: string, count: number, on: boolean, pick: () => void) => (
    <button
      key={label}
      type="button"
      onClick={() => {
        pick();
        setPage(0);
      }}
      aria-pressed={on}
      className={`status-label !px-2.5 !py-1 !text-[0.8125rem] cursor-pointer ${on ? "status-completed" : "status-not-sent hover:!border-ink hover:!text-ink"}`}
    >
      {label} <span className="ml-1.5 opacity-70">{count}</span>
    </button>
  );

  return (
    <section>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h2 className="heading-2 flex items-center gap-3">
          Notes
          <span className="tag !font-sans !text-[0.8125rem]">{notes.length}</span>
        </h2>
        {canWrite && !writing && (
          <button type="button" className="button gap-2" onClick={() => setWriting(true)}>
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden className="h-4 w-4">
              <path d="M10 4v12M4 10h12" />
            </svg>
            New note
          </button>
        )}
      </div>

      {writing && (
        <form className="client-panel mb-5 bg-panel p-6 sm:p-7" onSubmit={(e) => e.preventDefault()}>
          <label htmlFor="note-subject" className="eyebrow mb-3 block">
            Subject
          </label>
          <input id="note-subject" className="field mb-5 w-full" placeholder="For example, Coaching session 7" />
          <label htmlFor="note-text" className="eyebrow mb-3 block">
            Note
          </label>
          <textarea id="note-text" rows={4} className="field w-full resize-y" placeholder={`Write a note about ${first}`} />
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              <span className="status-label status-sent">Seen by Admins</span>
              <span className="status-label status-sent">Seen by Sasha Quinn</span>
            </div>
            <div className="flex gap-3">
              <button type="button" className="button-quiet" onClick={() => setWriting(false)}>
                Cancel
              </button>
              <button type="submit" className="button">
                Save note
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="client-panel bg-panel">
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
            {chip("All", notes.length, author === null, () => setAuthor(null))}
            {authors.map(([a, c]) => chip(name(a), c, author === a, () => setAuthor(a)))}
          </div>
        </div>

        {slice.length === 0 ? (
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
                    <span className="hidden w-14 shrink-0 text-xs leading-tight text-muted sm:block">{n.when.split(",")[0].replace(" 2026", "")}</span>
                    <span className="min-w-0 flex-1">
                      <span className="mb-1 block text-xs text-muted sm:hidden">
                        {n.when.split(",")[0].replace(" 2026", "")} · {name(n.author)}
                      </span>
                      <span className="block font-medium sm:truncate">{n.subject}</span>
                      {!open && <span className="mt-0.5 block truncate text-sm text-muted">{n.text}</span>}
                    </span>
                    <span className="hidden sm:inline-flex">
                      <span className={`status-label ${n.author === you ? "status-sent" : "status-not-sent"}`}>{name(n.author)}</span>
                    </span>
                    <Chevron open={open} />
                  </button>
                  {open && (
                    <div className="px-6 pb-6 sm:px-7 sm:pl-[6.25rem]">
                      <div className="mb-4 flex items-center gap-3">
                        <span className="client-avatar client-avatar-small" aria-hidden>
                          {initials(n.author)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm">{name(n.author)}</p>
                          <p className="text-xs text-muted">{n.when}</p>
                        </div>
                        <span className="status-label status-not-sent">{n.role}</span>
                      </div>
                      <p className="max-w-[70ch] leading-relaxed">{n.text}</p>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-ink/10 px-6 py-4 sm:px-7">
          <p className="text-sm">
            {shown.length === 0 ? "0" : `${current * PAGE + 1}–${current * PAGE + slice.length}`} of {shown.length}
          </p>
          <div className="flex items-center gap-2">
            <button type="button" className="button-quiet !min-h-0 !px-3 !py-1.5 text-sm disabled:cursor-default disabled:opacity-35" disabled={current === 0} onClick={() => setPage(current - 1)}>
              Newer
            </button>
            {Array.from({ length: pages }, (_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setPage(i)}
                aria-current={i === current ? "page" : undefined}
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
      </div>
    </section>
  );
}
