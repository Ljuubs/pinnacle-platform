// Splits running text into two balanced columns for the PDF, the way the
// v5.5 design flows its introduction and summary pages. The PDF library
// cannot flow text from one column into the next, so this measures each
// word with the real font and breaks the text where the first column
// should end. Server only (reads the font files).

import "server-only";

import * as fontkit from "fontkit";

import type { Block } from "./template.ts";

/** One piece of column text: a bold heading line, a paragraph, or a bullet point. */
export type ColumnItem = { kind: "heading" | "paragraph" | "bullet"; text: string; continues?: boolean };

export interface TextMetrics {
  /** The width of a string in points. */
  width(text: string, bold?: boolean): number;
}

export function fontMetrics(regularFile: string, boldFile: string, size: number): TextMetrics {
  const regular = fontkit.openSync(regularFile) as fontkit.Font;
  const bold = fontkit.openSync(boldFile) as fontkit.Font;
  const measure = (font: fontkit.Font, text: string) => (font.layout(text).advanceWidth / font.unitsPerEm) * size;
  return { width: (text, isBold = false) => measure(isBold ? bold : regular, text) };
}

/** The lines a piece of text wraps to at this width (greedy, word by word). */
export function wrap(text: string, width: number, metrics: TextMetrics, bold = false): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && metrics.width(next, bold) > width) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function itemsFrom(heading: string | null, blocks: Block[]): ColumnItem[] {
  const items: ColumnItem[] = heading ? [{ kind: "heading", text: heading }] : [];
  for (const b of blocks) {
    if (typeof b === "string") items.push({ kind: "paragraph", text: b });
    else for (const li of b.list) items.push({ kind: "bullet", text: li });
  }
  return items;
}

export interface ColumnLayout {
  lineHeight: number;
  paragraphGap: number;
  bulletGap: number;
  bulletIndent: number;
  width: number;
}

const gapAfter = (item: ColumnItem, l: ColumnLayout) =>
  item.kind === "paragraph" ? l.paragraphGap : item.kind === "bullet" ? l.bulletGap : 0;
const widthFor = (item: ColumnItem, l: ColumnLayout) => (item.kind === "bullet" ? l.width - l.bulletIndent : l.width);

/**
 * Splits the items into two columns of about the same height, the first
 * never shorter than the second. A paragraph may be split between lines;
 * its second half carries on at the top of the second column.
 */
export function splitColumns(items: ColumnItem[], layout: ColumnLayout, metrics: TextMetrics): [ColumnItem[], ColumnItem[]] {
  const lines = items.map((it) => wrap(it.text, widthFor(it, layout), metrics, it.kind === "heading"));
  const height = (i: number) => lines[i].length * layout.lineHeight + gapAfter(items[i], layout);
  const total = items.reduce((sum, _, i) => sum + height(i), 0);
  const target = total / 2;

  let used = 0;
  for (let i = 0; i < items.length; i++) {
    if (used + height(i) <= target + layout.lineHeight / 2) {
      used += height(i);
      continue;
    }
    // This item crosses the middle: split a paragraph at a line, otherwise move it whole.
    const fit = Math.ceil((target - used) / layout.lineHeight);
    if (items[i].kind === "paragraph" && fit > 0 && fit < lines[i].length) {
      const first = lines[i].slice(0, fit).join(" ");
      const rest = lines[i].slice(fit).join(" ");
      return [
        [...items.slice(0, i), { kind: "paragraph", text: first, continues: true }],
        [{ kind: "paragraph", text: rest }, ...items.slice(i + 1)],
      ];
    }
    if (i === 0) return [[items[0]], items.slice(1)];
    return [items.slice(0, i), items.slice(i)];
  }
  return [items, []];
}
