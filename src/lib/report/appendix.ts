// The appendix's tables of answers, laid out page by page as in Mike's
// report of 18 Nov 2026 (its pages 14 to 16): question, domain and answer
// columns, one table per section. Positions are in points, measured from
// that PDF. Pure layout, no drawing (that is in pdf.tsx), so it can be tested.

import type { PlainReport } from "../assessments/build.ts";
import { wrap, type TextMetrics } from "./wrap.ts";

export const APPENDIX = {
  size: 7.44,
  line: 9.77,
  left: 69.73,
  right: 525.27,
  /** Where the domain and answer columns start (their dividing lines). */
  col1: 390.47,
  col2: 502.03,
  /** Post-program reports: where the pre-program answer column starts (the domain column ends there). */
  colPre: 478.79,
  questionX: 71.12,
  domainX: 392.33,
  answerX: 514.17,
  /** Post-program reports: the centre of the pre-program answers. */
  preAnswerX: 490.41,
  /** Space above and below a row's text: normal, and close together. */
  pad: 2.32,
  tightPad: 1.39,
  border: 0.47,
  rule: "#d3d3d3",
  headerTop: 166.88,
  headerHeight: 20.45,
  sectionGap: 32.53,
  /** Tables end above this line, clear of the page number. */
  bottom: 790,
};
/**
 * The width questions wrap at. Any width from 319.35 to 320.3 breaks all 70
 * current questions exactly where Mike's report does; this is the middle.
 */
const APPENDIX_QUESTION_WIDTH = 319.8;
const domainWidth = (comparison: boolean) => (comparison ? APPENDIX.colPre : APPENDIX.col2) - APPENDIX.domainX - 1.4;


export interface AppendixRow {
  question: string[];
  domain: string[];
  answer: number;
  /** Post-program reports: the same question's pre-program answer. */
  preAnswer?: number | null;
}
export interface PlacedTable {
  section: string;
  top: number;
  pad: number;
  rows: AppendixRow[];
}

export const rowHeight = (row: AppendixRow, first: boolean, pad: number) =>
  (first ? 0 : APPENDIX.border) + 2 * pad + Math.max(row.question.length, row.domain.length, 1) * APPENDIX.line;
export const tableHeight = (rows: AppendixRow[], pad: number) =>
  APPENDIX.headerHeight + rows.reduce((sum, r, i) => sum + rowHeight(r, i === 0, pad), 0);

/**
 * Lays the appendix tables out on pages: one table per section, in question
 * order. A section that does not fit below the one before starts a new
 * page; one too long for a page at normal spacing is drawn closer together
 * (as the original's first appendix page is); only one too long even then is
 * split, carrying on under the same heading on the next page.
 */
export function layoutAppendix(
  items: (PlainReport["appendix"][number] & { preAnswer?: number | null })[],
  metrics: TextMetrics,
  comparison = false,
): PlacedTable[][] {
  const sections: { name: string; rows: AppendixRow[] }[] = [];
  for (const item of items) {
    let s = sections[sections.length - 1];
    if (!s || s.name !== item.section) sections.push((s = { name: item.section, rows: [] }));
    s.rows.push({
      question: wrap(item.text, APPENDIX_QUESTION_WIDTH, metrics),
      // A section with a single domain of the same name (Attachment) leaves the column empty, as the original does.
      domain: item.domain === item.section ? [] : wrap(item.domain, domainWidth(comparison), metrics),
      answer: item.answer,
      ...(comparison ? { preAnswer: item.preAnswer ?? null } : {}),
    });
  }

  const pages: PlacedTable[][] = [[]];
  let y = APPENDIX.headerTop;
  const room = () => APPENDIX.bottom - y;
  const newPage = () => {
    pages.push([]);
    y = APPENDIX.headerTop;
  };
  for (const s of sections) {
    let rows = s.rows;
    if (tableHeight(rows, APPENDIX.pad) > room() && y > APPENDIX.headerTop) newPage();
    let pad = tableHeight(rows, APPENDIX.pad) <= room() ? APPENDIX.pad : APPENDIX.tightPad;
    // Still too long for a whole page: split it, carrying on under the same heading.
    while (tableHeight(rows, pad) > room()) {
      let n = 1;
      while (n < rows.length && tableHeight(rows.slice(0, n + 1), pad) <= room()) n++;
      pages[pages.length - 1].push({ section: s.name, top: y, pad, rows: rows.slice(0, n) });
      rows = rows.slice(n);
      newPage();
      pad = tableHeight(rows, APPENDIX.pad) <= room() ? APPENDIX.pad : APPENDIX.tightPad;
    }
    pages[pages.length - 1].push({ section: s.name, top: y, pad, rows });
    y += tableHeight(rows, pad) + APPENDIX.sectionGap;
  }
  return pages.filter((p) => p.length > 0);
}
