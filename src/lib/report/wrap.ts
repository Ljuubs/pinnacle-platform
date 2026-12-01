// Greedy word wrapping with real font measurements, shared by the column
// splitter, the appendix layout and the PDF's body text. No font loading
// here, so tests can use it.

export interface TextMetrics {
  /** The width of a string in points. */
  width(text: string, bold?: boolean): number;
}

export interface WrapOptions {
  /** Also break after a hyphen or a dash inside a word, as a web browser does ("follow-" / "through"). */
  breakAfterDashes?: boolean;
}

/** The pieces a line may break between: words, or with breakAfterDashes, the parts of a word after each dash. */
function pieces(text: string, breakAfterDashes: boolean): { text: string; space: boolean }[] {
  const out: { text: string; space: boolean }[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const parts = breakAfterDashes ? word.split(/(?<=[-—])(?=.)/) : [word];
    parts.forEach((p, i) => out.push({ text: p, space: i === 0 }));
  }
  return out;
}

/** The lines a piece of text wraps to at this width (greedy, word by word). */
export function wrap(text: string, width: number, metrics: TextMetrics, bold = false, { breakAfterDashes = false }: WrapOptions = {}): string[] {
  const lines: string[] = [];
  let line = "";
  for (const piece of pieces(text, breakAfterDashes)) {
    const next = line ? `${line}${piece.space ? " " : ""}${piece.text}` : piece.text;
    if (line && metrics.width(next, bold) > width) {
      lines.push(line);
      line = piece.text;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}
