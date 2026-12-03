"use client";

// The formatting editor for an email's message: bold, italic, underline,
// three text sizes, bulleted and numbered lists, links, merge tags and
// buttons. Built on Tiptap (open source). It edits the document format in
// src/lib/email/doc.ts; the server checks that document again on saving.

import { mergeAttributes, Mark, Node } from "@tiptap/core";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { NodeSelection } from "@tiptap/pm/state";
import { forwardRef, useImperativeHandle, useState } from "react";

import { BUTTON_TARGETS, type ButtonTarget, type Doc } from "@/lib/email/doc.ts";

const MergeTag = Node.create({
  name: "mergeTag",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  addAttributes: () => ({ tag: { default: "" } }),
  parseHTML: () => [{ tag: "span[data-merge-tag]", getAttrs: (el) => ({ tag: (el as HTMLElement).dataset.mergeTag }) }],
  renderHTML: ({ node, HTMLAttributes }) => [
    "span",
    mergeAttributes(HTMLAttributes, { "data-merge-tag": node.attrs.tag, class: "merge-tag" }),
    `{${node.attrs.tag}}`,
  ],
  renderText: ({ node }) => `{${node.attrs.tag}}`,
});

const EmailButton = Node.create({
  name: "emailButton",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes: () => ({ text: { default: "Sign in" }, target: { default: "sign-in" }, url: { default: "" } }),
  parseHTML: () => [{ tag: "div[data-email-button]" }],
  renderHTML: ({ node }) => {
    const where = BUTTON_TARGETS.find((t) => t.target === node.attrs.target)?.label ?? "";
    return [
      "div",
      { "data-email-button": "", class: "email-button-block", title: "Click to change the button" },
      ["span", { class: "email-button" }, node.attrs.text || "Button text"],
      [
        "span",
        { class: "email-button-where" },
        node.attrs.target === "url" ? node.attrs.url || "No web address yet" : where,
      ],
    ];
  },
});

const Size = Mark.create({
  name: "size",
  addAttributes: () => ({ size: { default: "large" } }),
  parseHTML: () => [{ tag: "span[data-size]", getAttrs: (el) => ({ size: (el as HTMLElement).dataset.size }) }],
  renderHTML: ({ HTMLAttributes, mark }) => [
    "span",
    mergeAttributes(HTMLAttributes, { "data-size": mark.attrs.size, class: `size-${mark.attrs.size}` }),
    0,
  ],
});

export interface RichTextHandle {
  insertTag: (tag: string) => void;
}

function ToolButton({
  on,
  label,
  active,
  children,
}: {
  on: () => void;
  label: string;
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={on}
      aria-label={label}
      aria-pressed={active}
      title={label}
      className={`flex h-8 min-w-8 items-center justify-center px-2 text-sm transition-colors ${active ? "bg-ink text-canvas" : "hover:bg-ink/10"}`}
    >
      {children}
    </button>
  );
}

function ButtonSettings({ editor }: { editor: Editor }) {
  const selected = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const sel = e.state.selection;
      return sel instanceof NodeSelection && sel.node.type.name === "emailButton"
        ? { ...(sel.node.attrs as { text: string; target: ButtonTarget; url: string }) }
        : null;
    },
  });
  if (!selected) return null;
  const set = (attrs: Partial<typeof selected>) => editor.chain().updateAttributes("emailButton", attrs).run();
  return (
    <div className="grid gap-3 border-t border-ink/15 bg-ink/[0.03] p-3 sm:grid-cols-2">
      <label className="flex flex-col gap-1">
        <span className="eyebrow">Button text</span>
        <input
          className="field text-sm"
          value={selected.text}
          maxLength={60}
          onChange={(e) => set({ text: e.currentTarget.value })}
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className="eyebrow">Button leads to</span>
        <select
          className="field text-sm"
          value={selected.target}
          onChange={(e) => set({ target: e.currentTarget.value as ButtonTarget })}
        >
          {BUTTON_TARGETS.map((t) => (
            <option key={t.target} value={t.target}>
              {t.label}
            </option>
          ))}
        </select>
      </label>
      {selected.target === "url" && (
        <label className="flex flex-col gap-1 sm:col-span-2">
          <span className="eyebrow">Web address</span>
          <input
            className="field text-sm"
            placeholder="https://"
            value={selected.url}
            onChange={(e) => set({ url: e.currentTarget.value })}
          />
        </label>
      )}
      <button
        type="button"
        onClick={() => editor.chain().focus().deleteSelection().run()}
        className="justify-self-start text-sm text-muted link"
      >
        Remove this button
      </button>
    </div>
  );
}

function LinkBar({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const [href, setHref] = useState<string>(editor.getAttributes("link").href ?? "https://");
  const apply = () => {
    const value = href.trim();
    if (!value || value === "https://") editor.chain().focus().extendMarkRange("link").unsetLink().run();
    else editor.chain().focus().extendMarkRange("link").setLink({ href: value }).run();
    onClose();
  };
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-ink/15 bg-ink/[0.03] p-3">
      <input
        className="field min-w-0 flex-1 text-sm"
        autoFocus
        value={href}
        onChange={(e) => setHref(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            apply();
          }
          if (e.key === "Escape") onClose();
        }}
        aria-label="Link address"
        placeholder="https://"
      />
      <button type="button" onClick={apply} className="button-quiet">
        Apply
      </button>
      {editor.isActive("link") && (
        <button
          type="button"
          onClick={() => {
            editor.chain().focus().extendMarkRange("link").unsetLink().run();
            onClose();
          }}
          className="text-sm text-muted link"
        >
          Remove link
        </button>
      )}
    </div>
  );
}

function Toolbar({
  editor,
  linking,
  setLinking,
}: {
  editor: Editor;
  linking: boolean;
  setLinking: (fn: (v: boolean) => boolean) => void;
}) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      link: e.isActive("link"),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      size: (e.getAttributes("size").size as string | undefined) ?? "normal",
    }),
  });
  const chain = () => editor.chain().focus();
  return (
    <div
      className="flex flex-wrap items-center gap-1 border-b border-ink/15 p-1.5"
      role="toolbar"
      aria-label="Formatting"
    >
      <select
        aria-label="Text size"
        value={state.size}
        onChange={(e) => {
          const size = e.currentTarget.value;
          if (size === "normal") chain().unsetMark("size").run();
          else chain().setMark("size", { size }).run();
        }}
        className="h-8 bg-transparent px-1 text-sm"
      >
        <option value="small">Small</option>
        <option value="normal">Normal</option>
        <option value="large">Large</option>
      </select>
      <span className="mx-1 h-5 w-px bg-ink/15" />
      <ToolButton label="Bold" active={state.bold} on={() => chain().toggleBold().run()}>
        <b>B</b>
      </ToolButton>
      <ToolButton label="Italic" active={state.italic} on={() => chain().toggleItalic().run()}>
        <i className="font-serif">I</i>
      </ToolButton>
      <ToolButton label="Underline" active={state.underline} on={() => chain().toggleUnderline().run()}>
        <u>U</u>
      </ToolButton>
      <span className="mx-1 h-5 w-px bg-ink/15" />
      <ToolButton label="Bulleted list" active={state.bullet} on={() => chain().toggleBulletList().run()}>
        •≡
      </ToolButton>
      <ToolButton label="Numbered list" active={state.ordered} on={() => chain().toggleOrderedList().run()}>
        1.≡
      </ToolButton>
      <span className="mx-1 h-5 w-px bg-ink/15" />
      <ToolButton label="Link" active={state.link || linking} on={() => setLinking((v) => !v)}>
        Link
      </ToolButton>
      <ToolButton
        label="Add a button"
        on={() =>
          chain()
            .insertContent({ type: "emailButton", attrs: { text: "Sign in", target: "sign-in", url: "" } })
            .run()
        }
      >
        + Button
      </ToolButton>
      <span className="mx-1 h-5 w-px bg-ink/15" />
      <ToolButton label="Clear formatting" on={() => chain().unsetAllMarks().run()}>
        Clear
      </ToolButton>
      <ToolButton label="Undo" on={() => chain().undo().run()}>
        ↶
      </ToolButton>
      <ToolButton label="Redo" on={() => chain().redo().run()}>
        ↷
      </ToolButton>
    </div>
  );
}

export const RichText = forwardRef<RichTextHandle, { initial: Doc; onChange: (doc: Doc) => void; onFocus: () => void }>(
  function RichText({ initial, onChange, onFocus }, ref) {
    const [linking, setLinking] = useState(false);
    const editor = useEditor({
      immediatelyRender: false,
      extensions: [
        StarterKit.configure({
          heading: false,
          code: false,
          codeBlock: false,
          blockquote: false,
          strike: false,
          horizontalRule: false,
          link: { openOnClick: false, autolink: true, defaultProtocol: "https" },
        }),
        MergeTag,
        EmailButton,
        Size,
      ],
      content: initial,
      editorProps: {
        attributes: {
          class: "email-editor min-h-72 px-4 py-4 text-sm leading-relaxed focus:outline-none",
          "aria-label": "Message",
        },
      },
      onUpdate: ({ editor: e }) => onChange(e.getJSON() as Doc),
      onFocus,
    });

    useImperativeHandle(ref, () => ({
      insertTag: (tag) => editor?.chain().focus().insertContent({ type: "mergeTag", attrs: { tag } }).run(),
    }));

    if (!editor) return <div className="field min-h-80" aria-busy />;
    return (
      <div className="border border-ink/25 bg-panel focus-within:border-ink">
        <Toolbar editor={editor} linking={linking} setLinking={setLinking} />
        {linking && <LinkBar editor={editor} onClose={() => setLinking(false)} />}
        <EditorContent editor={editor} />
        <ButtonSettings editor={editor} />
      </div>
    );
  },
);
