"use client";

// The merge tags an Admin adds: a name in curly brackets that points to some
// words, a web address or an uploaded file, the same in every email.

import { useActionState, useState } from "react";

import { CUSTOM_TAG_LIMITS, EMAIL_FILE, type CustomTagKind } from "@/lib/email/templates.ts";

import { deleteTag, saveTag } from "../actions.ts";

export interface TagView {
  name: string;
  value: string;
  kind: CustomTagKind;
  fileName: string | null;
}

const KINDS: { kind: CustomTagKind; label: string }[] = [
  { kind: "text", label: "Words" },
  { kind: "link", label: "Web address" },
  { kind: "file", label: "File" },
];

const KIND_NAME: Record<CustomTagKind, string> = { text: "Words", link: "Web address", file: "File" };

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

/** The field for what a merge tag points to: words, a web address, or a file. */
function Target({
  kind,
  value,
  onChange,
  label,
}: {
  kind: CustomTagKind;
  value?: string;
  onChange?: (v: string) => void;
  label?: string;
}) {
  if (kind === "file")
    return (
      <input
        type="file"
        name="file"
        accept={EMAIL_FILE.accept}
        aria-label={label}
        onChange={(e) => onChange?.(e.currentTarget.files?.[0]?.name ?? "")}
        className="field min-w-0 flex-1 text-sm file:mr-3 file:border-0 file:bg-transparent file:text-sm file:underline"
        required
      />
    );
  return (
    <input
      name="value"
      type={kind === "link" ? "url" : "text"}
      value={value}
      maxLength={CUSTOM_TAG_LIMITS.value}
      placeholder={kind === "link" ? "https://…" : "for example, Pinnacle Summit, Lisbon"}
      onChange={(e) => onChange?.(e.currentTarget.value)}
      aria-label={label}
      className="field min-w-0 flex-1 text-sm"
      required
    />
  );
}

function TagRow({ tag }: { tag: TagView }) {
  const [text, setText] = useState(tag.kind === "file" ? "" : tag.value);
  const [saved, save, saving] = useActionState(saveTag, null);
  const [removed, remove, removing] = useActionState(deleteTag, null);
  const unchanged = tag.kind === "file" ? !text : text === tag.value;
  return (
    <li className="grid gap-2 border-b border-ink/10 py-2 sm:grid-cols-[12rem_minmax(0,1fr)] sm:items-start sm:px-2">
      <div className="flex flex-col items-start gap-1">
        <span className="merge-tag-chip">{`{${tag.name}}`}</span>
        <span className="text-xs text-muted">{KIND_NAME[tag.kind]}</span>
      </div>
      <div className="flex flex-col gap-2">
        {tag.kind === "file" && (
          <a href={tag.value} target="_blank" rel="noreferrer" className="link self-start text-sm">
            {tag.fileName}
          </a>
        )}
        <form action={save} className="flex flex-wrap items-center gap-3">
          <input type="hidden" name="name" value={tag.name} />
          <Target
            kind={tag.kind}
            value={text}
            onChange={setText}
            label={tag.kind === "file" ? `A new file for {${tag.name}}` : `What {${tag.name}} points to`}
          />
          <button type="submit" disabled={saving || unchanged} className="button-quiet">
            {saving ? "Saving…" : tag.kind === "file" ? "Replace file" : "Save"}
          </button>
        </form>
        <form action={remove}>
          <input type="hidden" name="name" value={tag.name} />
          <button type="submit" disabled={removing} className="text-xs text-muted link">
            {removing ? "Deleting…" : "Delete this merge tag"}
          </button>
        </form>
        <Result result={removed?.error ? removed : saved} />
      </div>
    </li>
  );
}

export function MergeTags({ tags }: { tags: TagView[] }) {
  const [kind, setKind] = useState<CustomTagKind>("text");
  // After an Add, the form clears; start again from "Words".
  const [result, add, adding] = useActionState(
    async (previous: Awaited<ReturnType<typeof saveTag>>, form: FormData) => {
      const r = await saveTag(previous, form);
      if (!r?.error) setKind("text");
      return r;
    },
    null,
  );
  return (
    <div>
      {tags.length > 0 && (
        <ul className="mb-8 border-t border-ink/10">
          {tags.map((t) => (
            <TagRow key={`${t.name}:${t.value}`} tag={t} />
          ))}
        </ul>
      )}
      <form action={add} className="flex flex-col gap-4">
        <input type="hidden" name="isNew" value="1" />
        <input type="hidden" name="kind" value={kind} />
        <div className="grid gap-4 sm:grid-cols-[12rem_minmax(0,1fr)_auto] sm:items-end">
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
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <span className="eyebrow">Points to</span>
              <div role="radiogroup" aria-label="What it points to" className="flex gap-3 text-sm">
                {KINDS.map((k) => (
                  <label key={k.kind} className="flex items-center gap-1.5">
                    <input type="radio" name="pointsTo" checked={kind === k.kind} onChange={() => setKind(k.kind)} />
                    {k.label}
                  </label>
                ))}
              </div>
            </div>
            <Target key={kind} kind={kind} label="Points to" />
          </div>
          <button type="submit" disabled={adding} className="button">
            {adding ? "Adding…" : "Add"}
          </button>
        </div>
      </form>
      <div className="mt-3">
        <Result result={result} />
      </div>
      <p className="mt-3 max-w-[72ch] text-xs text-muted">
        Give it a short name, choose what it points to, and press Add. Then, in any email, click it in the list of merge
        tags to put it in. Files (PDF, Word, PowerPoint, Excel or an image, up to 4 MB) can be opened by anyone with the
        email, so add only what is meant to be shared.
      </p>
    </div>
  );
}
