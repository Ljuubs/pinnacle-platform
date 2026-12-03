// An email's message, as the formatting editor on the Emails page writes it
// (the editor's own document format, a tree of paragraphs, lists, text,
// merge tags and buttons). Pure: no database, no browser, so it is tested
// directly and runs both in the editor's preview and on the server.
//
// The server never stores or sends HTML typed by anyone: it keeps this
// tree, checks every part of it against the short list below, and builds
// the email's HTML itself, escaping all text.

/** Text styles. Sizes are a short list on purpose: email apps show other sizes unreliably. */
export type Mark =
  | { type: "bold" }
  | { type: "italic" }
  | { type: "underline" }
  | { type: "link"; attrs: { href: string } }
  | { type: "size"; attrs: { size: "small" | "large" } };

export interface TextNode {
  type: "text";
  text: string;
  marks?: Mark[];
}
export interface MergeTagNode {
  type: "mergeTag";
  attrs: { tag: string };
  marks?: Mark[];
}
export interface HardBreakNode {
  type: "hardBreak";
}
export type Inline = TextNode | MergeTagNode | HardBreakNode;

export interface ParagraphNode {
  type: "paragraph";
  content?: Inline[];
}

/** Where a button can lead. */
export type ButtonTarget = "sign-in" | "portal" | "team" | "login-link" | "url";

export interface ButtonNode {
  type: "emailButton";
  attrs: { text: string; target: ButtonTarget; url: string };
}
export interface ListItemNode {
  type: "listItem";
  content: ParagraphNode[];
}
export interface ListNode {
  type: "bulletList" | "orderedList";
  content: ListItemNode[];
}
export type Block = ParagraphNode | ButtonNode | ListNode;

export interface Doc {
  type: "doc";
  content: Block[];
}

export const BUTTON_TARGETS: { target: ButtonTarget; label: string }[] = [
  { target: "sign-in", label: "Sign-in page" },
  { target: "portal", label: "Client portal (their assessments and reports)" },
  { target: "team", label: "Team dashboard" },
  { target: "login-link", label: "Their personal link to choose a password (login emails only)" },
  { target: "url", label: "A web address" },
];

// ---------------------------------------------------------------- building (for the original wording)

/** A paragraph from a string; "{first name}" and the like become merge tags. */
export function para(text: string): ParagraphNode {
  const content: Inline[] = [];
  for (const piece of text.split(/(\{[^{}]+\})/)) {
    if (!piece) continue;
    const tag = /^\{([^{}]+)\}$/.exec(piece);
    content.push(tag ? { type: "mergeTag", attrs: { tag: tag[1] } } : { type: "text", text: piece });
  }
  return { type: "paragraph", content };
}

/** Two lines in one paragraph, such as a sign-off. */
export function lines(...texts: string[]): ParagraphNode {
  const content: Inline[] = [];
  texts.forEach((t, i) => {
    if (i > 0) content.push({ type: "hardBreak" });
    content.push(...(para(t).content ?? []));
  });
  return { type: "paragraph", content };
}

export function smallPrint(text: string): ParagraphNode {
  return {
    type: "paragraph",
    content: (para(text).content ?? []).map(
      (n) => ({ ...n, marks: [{ type: "size", attrs: { size: "small" } }] }) as Inline,
    ),
  };
}

export const button = (text: string, target: ButtonTarget, url = ""): ButtonNode => ({
  type: "emailButton",
  attrs: { text, target, url },
});

export const doc = (...content: Block[]): Doc => ({ type: "doc", content });

// ---------------------------------------------------------------- checking

export class DocError extends Error {
  name = "DocError";
}

const LIMIT = { nodes: 2000, text: 6000, button: 60, url: 500 };

export const isWebAddress = (s: string) => /^https:\/\/[^\s<>"]+$/i.test(s) && s.length <= LIMIT.url;
const isLinkHref = (s: string) =>
  (/^https?:\/\/[^\s<>"]+$/i.test(s) || /^mailto:[^\s<>"@]+@[^\s<>"]+$/i.test(s)) && s.length <= LIMIT.url;

function cleanMarks(marks: unknown): Mark[] | undefined {
  if (marks === undefined) return undefined;
  if (!Array.isArray(marks)) throw new DocError("Unknown text style.");
  return marks.map((m): Mark => {
    switch (m?.type) {
      case "bold":
      case "italic":
      case "underline":
        return { type: m.type };
      case "link":
        if (typeof m.attrs?.href !== "string" || !isLinkHref(m.attrs.href.trim()))
          throw new DocError("A link needs a full web address starting with https://, or an email address.");
        return { type: "link", attrs: { href: m.attrs.href.trim() } };
      case "size":
        if (m.attrs?.size !== "small" && m.attrs?.size !== "large") throw new DocError("Unknown text size.");
        return { type: "size", attrs: { size: m.attrs.size } };
      default:
        throw new DocError("Unknown text style.");
    }
  });
}

/**
 * Checks a message from the editor and returns a clean copy holding only
 * what is allowed (anything else is refused, never passed on).
 */
export function cleanDoc(input: unknown): Doc {
  let count = 0;
  const tick = () => {
    if (++count > LIMIT.nodes) throw new DocError("The message is too long.");
  };
  const inline = (n: unknown): Inline => {
    tick();
    const node = n as Record<string, unknown> & { attrs?: Record<string, unknown> };
    switch (node?.type) {
      case "text":
        if (typeof node.text !== "string" || !node.text) throw new DocError("Empty text.");
        return { type: "text", text: node.text, ...(node.marks ? { marks: cleanMarks(node.marks) } : {}) };
      case "mergeTag":
        if (typeof node.attrs?.tag !== "string" || !/^[a-z0-9][a-z0-9 -]{0,39}$/i.test(node.attrs.tag))
          throw new DocError("Unknown merge tag.");
        return {
          type: "mergeTag",
          attrs: { tag: node.attrs.tag },
          ...(node.marks ? { marks: cleanMarks(node.marks) } : {}),
        };
      case "hardBreak":
        return { type: "hardBreak" };
      default:
        throw new DocError("The message holds something the editor cannot send.");
    }
  };
  const paragraph = (n: Record<string, unknown>): ParagraphNode => {
    if (n.content !== undefined && !Array.isArray(n.content)) throw new DocError("Malformed paragraph.");
    const content = ((n.content as unknown[]) ?? []).map(inline);
    return content.length ? { type: "paragraph", content } : { type: "paragraph" };
  };
  const block = (n: unknown): Block => {
    tick();
    const node = n as Record<string, unknown> & { attrs?: Record<string, unknown> };
    switch (node?.type) {
      case "paragraph":
        return paragraph(node);
      case "emailButton": {
        const text = typeof node.attrs?.text === "string" ? node.attrs.text.trim() : "";
        const target = node.attrs?.target as ButtonTarget;
        const url = typeof node.attrs?.url === "string" ? node.attrs.url.trim() : "";
        if (!text) throw new DocError("Every button needs its button text.");
        if (text.length > LIMIT.button) throw new DocError(`Button text is at most ${LIMIT.button} characters.`);
        if (!BUTTON_TARGETS.some((t) => t.target === target)) throw new DocError("Choose where each button leads.");
        if (target === "url" && !isWebAddress(url))
          throw new DocError("A button leading to a web address needs a full address starting with https://.");
        return { type: "emailButton", attrs: { text, target, url: target === "url" ? url : "" } };
      }
      case "bulletList":
      case "orderedList": {
        if (!Array.isArray(node.content) || node.content.length === 0) throw new DocError("Empty list.");
        return {
          type: node.type,
          content: node.content.map((item: Record<string, unknown>) => {
            tick();
            if (item?.type !== "listItem" || !Array.isArray(item.content)) throw new DocError("Malformed list.");
            // A list inside a list is flattened to its paragraphs: email apps show nested lists unevenly.
            const paras: ParagraphNode[] = [];
            for (const c of item.content as Record<string, unknown>[]) {
              if (c?.type === "paragraph") paras.push(paragraph(c));
              else if (c?.type === "bulletList" || c?.type === "orderedList") {
                for (const inner of (c.content as Record<string, unknown>[]) ?? [])
                  for (const p of (inner?.content as Record<string, unknown>[]) ?? [])
                    if (p?.type === "paragraph") paras.push(paragraph(p));
              } else throw new DocError("Malformed list.");
            }
            return { type: "listItem", content: paras.length ? paras : [{ type: "paragraph" }] };
          }),
        };
      }
      default:
        throw new DocError("The message holds something the editor cannot send.");
    }
  };
  const d = input as Record<string, unknown>;
  if (d?.type !== "doc" || !Array.isArray(d.content)) throw new DocError("The message could not be read.");
  const clean: Doc = { type: "doc", content: d.content.map(block) };
  if (plainText(clean).length > LIMIT.text) throw new DocError("The message is too long.");
  return clean;
}

// ---------------------------------------------------------------- reading

/** Every merge tag used in the message. */
export function tagsIn(d: Doc): string[] {
  const out = new Set<string>();
  const walk = (nodes: unknown[] | undefined) => {
    for (const n of nodes ?? []) {
      const node = n as { type: string; attrs?: { tag?: string }; content?: unknown[] };
      if (node.type === "mergeTag" && node.attrs?.tag) out.add(node.attrs.tag);
      walk(node.content);
    }
  };
  walk(d.content);
  return [...out];
}

export function buttonsIn(d: Doc): ButtonNode[] {
  return d.content.filter((b): b is ButtonNode => b.type === "emailButton");
}

/** The words of the message with merge tags as {tag}, for checking wording. */
export function plainText(d: Doc): string {
  return render(d, { values: (tag) => `{${tag}}`, link: () => "" }).text;
}

// ---------------------------------------------------------------- rendering

export interface RenderOptions {
  /** A merge tag's value; "" when there is none. */
  values: (tag: string) => string;
  /** Where a button leads. */
  link: (target: ButtonTarget, url: string) => string;
  /** Where a merge tag that is a web address or a file leads; "" or absent for text. */
  href?: (tag: string) => string;
}

const escape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const SIZE = { small: "13px", large: "19px" } as const;

function styled(html: string, marks: Mark[] | undefined): string {
  let out = html;
  for (const m of marks ?? []) {
    if (m.type === "bold") out = `<strong>${out}</strong>`;
    else if (m.type === "italic") out = `<em>${out}</em>`;
    else if (m.type === "underline") out = `<u>${out}</u>`;
    else if (m.type === "size")
      out = `<span style="font-size:${SIZE[m.attrs.size]}${m.attrs.size === "small" ? ";color:#616b84" : ""}">${out}</span>`;
  }
  const link = marks?.find((m): m is Extract<Mark, { type: "link" }> => m.type === "link");
  if (link) out = `<a href="${escape(link.attrs.href)}" style="color:#000;text-decoration:underline">${out}</a>`;
  return out;
}

/** A paragraph that only greets by first name, when there is no name: "Hello,". */
function greetingWithoutName(p: ParagraphNode, opts: RenderOptions): boolean {
  const c = p.content ?? [];
  return (
    c.length >= 2 &&
    c[0].type === "text" &&
    /^\s*Dear\s*$/.test(c[0].text) &&
    c[1].type === "mergeTag" &&
    c[1].attrs.tag === "first name" &&
    !opts.values("first name") &&
    c.slice(2).every((n) => n.type === "text" && /^[\s,]*$/.test(n.text))
  );
}

/** A paragraph that uses a merge tag with no value (such as a due date when there is none) is left out. */
function missingValue(p: ParagraphNode, opts: RenderOptions): boolean {
  return (p.content ?? []).some(
    (n) => n.type === "mergeTag" && n.attrs.tag !== "first name" && !opts.values(n.attrs.tag),
  );
}

function inlineHtml(nodes: Inline[] | undefined, opts: RenderOptions): string {
  return (nodes ?? [])
    .map((n) => {
      if (n.type === "hardBreak") return "<br>";
      if (n.type === "mergeTag") {
        const href = opts.href?.(n.attrs.tag);
        const linked = !!href && !n.marks?.some((m) => m.type === "link");
        const marks: Mark[] | undefined = linked
          ? [...(n.marks ?? []), { type: "link", attrs: { href: href! } }]
          : n.marks;
        return styled(escape(opts.values(n.attrs.tag)), marks);
      }
      return styled(escape(n.text), n.marks);
    })
    .join("");
}

function inlineText(nodes: Inline[] | undefined, opts: RenderOptions): string {
  let out = "";
  for (const n of nodes ?? []) {
    if (n.type === "hardBreak") out += "\n";
    else {
      const words = n.type === "mergeTag" ? opts.values(n.attrs.tag) : n.text;
      const tagHref = n.type === "mergeTag" ? opts.href?.(n.attrs.tag) : "";
      const link =
        n.marks?.find((m): m is Extract<Mark, { type: "link" }> => m.type === "link") ??
        (tagHref ? { type: "link" as const, attrs: { href: tagHref } } : undefined);
      out +=
        link && link.attrs.href.replace(/^mailto:/, "") !== words
          ? `${words} (${link.attrs.href.replace(/^mailto:/, "")})`
          : words;
    }
  }
  return out;
}

/** Builds the HTML (with inline styles, as email apps need) and plain-text versions of a message. */
export function render(d: Doc, opts: RenderOptions): { html: string; text: string } {
  const html: string[] = [];
  const text: string[] = [];
  const P = `<p style="margin:0 0 16px">`;
  for (const b of d.content) {
    if (b.type === "paragraph") {
      if (!b.content?.length) continue;
      if (greetingWithoutName(b, opts)) {
        html.push(`${P}Hello,</p>`);
        text.push("Hello,");
        continue;
      }
      if (missingValue(b, opts)) continue;
      html.push(`${P}${inlineHtml(b.content, opts)}</p>`);
      text.push(inlineText(b.content, opts));
    } else if (b.type === "emailButton") {
      const url = opts.link(b.attrs.target, b.attrs.url);
      html.push(
        `<p style="margin:24px 0"><a href="${escape(url)}" style="background:#000;color:#fff;padding:10px 18px;text-decoration:none;display:inline-block">${escape(b.attrs.text)}</a></p>`,
      );
      text.push(url ? `${b.attrs.text}: ${url}` : b.attrs.text);
    } else {
      const tag = b.type === "bulletList" ? "ul" : "ol";
      const items = b.content.map((item) => item.content.filter((p) => p.content?.length && !missingValue(p, opts)));
      html.push(
        `<${tag} style="margin:0 0 16px;padding-left:24px">${items
          .map((ps) => `<li style="margin:0 0 6px">${ps.map((p) => inlineHtml(p.content, opts)).join("<br>")}</li>`)
          .join("")}</${tag}>`,
      );
      text.push(
        items
          .map(
            (ps, i) =>
              `${b.type === "bulletList" ? "-" : `${i + 1}.`} ${ps.map((p) => inlineText(p.content, opts)).join("\n   ")}`,
          )
          .join("\n"),
      );
    }
  }
  return {
    html: [
      `<div style="font-family:Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;color:#000;max-width:560px">`,
      ...html,
      `</div>`,
    ].join("\n"),
    text: text.join("\n\n"),
  };
}
