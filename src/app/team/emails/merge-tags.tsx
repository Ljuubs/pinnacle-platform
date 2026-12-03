"use client";

// The merge tags an Admin adds: a name in curly brackets that stands for a
// piece of text (a web address, a phone number, a sign-off) used in emails.

import { useActionState, useState } from "react";

import { CUSTOM_TAG_LIMITS } from "@/lib/email/templates.ts";

import { deleteTag, saveTag } from "../actions.ts";

function Result({ result }: { result: { error?: string; done?: string } | null }) {
  if (result?.error)
    return (
      <p role="alert" className="text-sm">
        {result.error}
      </p>
    );
  if (result?.done)
    return (
      <p role="status" className="text-sm text-muted">
        {result.done}
      </p>
    );
  return null;
}

function TagRow({ name, value }: { name: string; value: string }) {
  const [text, setText] = useState(value);
  const [saved, save, saving] = useActionState(saveTag, null);
  const [removed, remove, removing] = useActionState(deleteTag, null);
  return (
    <li className="grid gap-2 border-b border-ink/10 py-2 sm:grid-cols-[12rem_minmax(0,1fr)] sm:items-start sm:px-2">
      <span className="merge-tag-chip self-start justify-self-start">{`{${name}}`}</span>
      <div className="flex flex-col gap-2">
        <form action={save} className="flex flex-wrap items-center gap-3">
          <input type="hidden" name="name" value={name} />
          <input
            name="value"
            value={text}
            maxLength={CUSTOM_TAG_LIMITS.value}
            onChange={(e) => setText(e.currentTarget.value)}
            aria-label={`Text for {${name}}`}
            className="field min-w-0 flex-1 text-sm"
          />
          <button type="submit" disabled={saving || text === value} className="button-quiet">
            {saving ? "Saving…" : "Save"}
          </button>
        </form>
        <form action={remove}>
          <input type="hidden" name="name" value={name} />
          <button type="submit" disabled={removing} className="text-xs text-muted link">
            {removing ? "Deleting…" : "Delete this merge tag"}
          </button>
        </form>
        <Result result={removed?.error ? removed : saved} />
      </div>
    </li>
  );
}

export function MergeTags({ tags }: { tags: { name: string; value: string }[] }) {
  const [result, add, adding] = useActionState(saveTag, null);
  return (
    <div>
      {tags.length > 0 && (
        <ul className="mb-8 border-t border-ink/10">
          {tags.map((t) => (
            <TagRow key={t.name} name={t.name} value={t.value} />
          ))}
        </ul>
      )}
      <form action={add} className="grid gap-4 sm:grid-cols-[12rem_minmax(0,1fr)_auto] sm:items-end">
        <input type="hidden" name="isNew" value="1" />
        <label className="flex flex-col gap-2">
          <span className="eyebrow">New merge tag</span>
          <input
            name="name"
            maxLength={CUSTOM_TAG_LIMITS.name}
            placeholder="booking link"
            className="field text-sm"
            required
          />
        </label>
        <label className="flex flex-col gap-2">
          <span className="eyebrow">Stands for</span>
          <input
            name="value"
            maxLength={CUSTOM_TAG_LIMITS.value}
            placeholder="https://…"
            className="field text-sm"
            required
          />
        </label>
        <button type="submit" disabled={adding} className="button">
          {adding ? "Adding…" : "Add"}
        </button>
      </form>
      <div className="mt-3">
        <Result result={result} />
      </div>
      <p className="mt-3 text-xs text-muted">
        Names use small letters, numbers, spaces and hyphens. A merge tag still used in an email cannot be deleted.
      </p>
    </div>
  );
}
