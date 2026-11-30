// Greedy word wrapping with real font measurements, shared by the column
// splitter and the appendix layout. No font loading here, so tests can use it.

export interface TextMetrics {
  /** The width of a string in points. */
  width(text: string, bold?: boolean): number;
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
