// Turns a checked report (scores and score-matched narratives, from
// assessments/build.ts) and a template's fixed text into everything the
// designed report shows, in page order. Both the on-screen report and the
// PDF draw from this one model.

import type { PairedReport, PlainReport, ReportDomain } from "../assessments/build.ts";
import { slug } from "../content/migration.ts";
import { checkTemplate, SECTION_STYLE, type Block, type ReportTemplate, type SectionStyle, type TextPart } from "./template.ts";

export interface DesignedDomain extends ReportDomain {
  description?: string;
  low?: string;
  high?: string;
  /** Scored so that a high score is the one to watch (shown as "reversed score"). */
  reversed?: boolean;
  /** Post-program reports: the same domain's pre-program score (null when there is none). */
  pre?: { displayScore: number; range: number } | null;
}

export interface DesignedSection {
  id: string;
  name: string;
  style: SectionStyle;
  intro: Block[];
  /** In the order the domain pages show them. */
  domains: DesignedDomain[];
  /** In the order the opening page describes them. */
  descriptions: DesignedDomain[];
  /** For radar sections: the domains in radar order, clockwise from the top. */
  radar?: { name: string; score: number; preScore: number | null; reversed: boolean }[];
}

export interface DesignedReport {
  kind: "pre" | "post";
  /** Post-program reports with the client's pre-program scores to show beside the post ones. */
  comparison: boolean;
  /** Put before each score narrative, if anything ("Post-program score: "). */
  narrativePrefix: string;
  title: string;
  programme: string;
  clientName: string;
  /** The date the client submitted the assessment (ISO). */
  date: string;
  confidentiality: string;
  introduction: TextPart;
  howToRead: TextPart;
  sections: DesignedSection[];
  summary: TextPart;
  /** False when the viewer may see only some sections (a coach). */
  complete: boolean;
  appendix: (PlainReport["appendix"][number] & { preAnswer?: number | null })[];
  formulaVersion: string;
  libraryVersion: string;
  templateVersion: string;
}

export interface ReportInput extends PlainReport {
  clientName: string;
  kind: "pre" | "post";
  completedAt: string;
  complete: boolean;
  libraryVersion: string;
  /** Post-program reports: the report beside the client's pre-program one (see pairReports). */
  paired?: PairedReport;
}

export function designReport(report: ReportInput, template: ReportTemplate): DesignedReport {
  const expected = report.kind === "pre" ? "pre-program" : "post-program";
  if (template.id !== expected) throw new Error(`A ${expected} report needs the ${expected} template.`);
  if (report.kind === "post" && !report.paired) throw new Error("A post-program report needs its pre-program pairing.");
  // A post-program report is drawn from its pairing: the post scores and
  // narratives, with the pre-program scores beside them.
  const source = report.kind === "post" ? report.paired! : report;
  const sections = source.sections.map((s) => ({ ...s, id: slug(s.name) }));
  checkTemplate(
    template,
    sections.flatMap((s) => s.domains.map((d) => ({ id: d.id, section: s.id }))),
  );

  return {
    kind: report.kind,
    comparison: report.kind === "post" && report.paired!.hasPre,
    narrativePrefix: template.narrativePrefix ?? "",
    title: template.title,
    programme: template.programme,
    clientName: report.clientName,
    date: report.completedAt,
    confidentiality: template.confidentiality,
    introduction: template.introduction,
    howToRead: template.howToRead,
    summary: template.summary,
    complete: report.complete,
    appendix: source.appendix,
    formulaVersion: report.formulaVersion,
    libraryVersion: report.libraryVersion,
    templateVersion: `${template.id} v${template.version}`,
    sections: sections.map((s) => {
      const text = template.sections[s.id];
      const domains: DesignedDomain[] = s.domains.map((d) => ({ ...d, ...template.domains[d.id] }));
      const byId = new Map(domains.map((d) => [d.id, d]));
      const inOrder = (order?: string[]) => (order ? order.map((id) => byId.get(id)!) : domains);
      return {
        id: s.id,
        name: s.name,
        style: SECTION_STYLE[s.id],
        intro: text.intro,
        domains: inOrder(text.pageOrder),
        descriptions: inOrder(text.descriptionOrder),
        radar: text.radarOrder?.map((id) => {
          const d = byId.get(id)!;
          return { name: d.name, score: d.displayScore, preScore: d.pre?.displayScore ?? null, reversed: d.reversed === true };
        }),
      };
    }),
  };
}
