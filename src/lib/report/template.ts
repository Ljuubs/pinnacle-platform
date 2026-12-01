// The fixed text of a report template (introduction, How to Read, section
// and domain introductions, summary), kept as data in content/ so wording
// changes never need code changes. The score-matched narratives come from
// the narrative library, not from here.

import postTemplateFile from "../../../content/report-template-post-v1.json" with { type: "json" };
import preTemplateFile from "../../../content/report-template-pre-v1.json" with { type: "json" };

/** A paragraph, or a bulleted list. */
export type Block = string | { list: string[] };

export interface TextPart {
  heading: string;
  paragraphs: Block[];
}

export interface SectionText {
  intro: Block[];
  /** Domain ids in the order the section's radar chart places them, clockwise from the top. */
  radarOrder?: string[];
  /** Domain ids in the order the domain pages show them, when not the usual order. */
  pageOrder?: string[];
  /** Domain ids in the order the opening page describes them, when not the usual order. */
  descriptionOrder?: string[];
}

export interface DomainText {
  /** A short definition, shown on the section's opening page. */
  description?: string;
  /** For two-ended traits (Inner Leadership): what a low and a high score look like. */
  low?: string;
  high?: string;
  /** Marked "(reversed score)" in the report: a high score means less of what the name says. */
  reversed?: boolean;
}

export interface ReportTemplate {
  id: "pre-program" | "post-program";
  version: number;
  title: string;
  programme: string;
  confidentiality: string;
  introduction: TextPart;
  howToRead: TextPart;
  sections: Record<string, SectionText>;
  domains: Record<string, DomainText>;
  summary: TextPart;
  /** Put before each score narrative (the post-program report's "Post-program score: "). */
  narrativePrefix?: string;
}

export const PRE_PROGRAM_TEMPLATE = preTemplateFile as ReportTemplate;
export const POST_PROGRAM_TEMPLATE = postTemplateFile as ReportTemplate;

/** The template for a report of this kind. */
export const templateFor = (kind: "pre" | "post"): ReportTemplate => (kind === "pre" ? PRE_PROGRAM_TEMPLATE : POST_PROGRAM_TEMPLATE);

/** How a section's results are drawn. Fixed by the v5.5 report design. */
export type SectionStyle = "radar-and-bars" | "two-ended-bars" | "ring";

export const SECTION_STYLE: Record<string, SectionStyle> = {
  "outer-leadership": "radar-and-bars",
  "inner-leadership": "two-ended-bars",
  attachment: "ring",
  "psychological-health": "radar-and-bars",
};

export class TemplateError extends Error {
  name = "TemplateError";
}

const blank = (s: unknown) => typeof s !== "string" || s.trim() === "";

function checkBlocks(blocks: Block[], where: string) {
  if (!Array.isArray(blocks) || blocks.length === 0) throw new TemplateError(`${where} has no text.`);
  for (const b of blocks) {
    if (typeof b === "string" ? blank(b) : !Array.isArray(b.list) || b.list.length === 0 || b.list.some(blank)) {
      throw new TemplateError(`${where} has a blank paragraph or list item.`);
    }
  }
}

/**
 * Checks a template covers the given sections and domains, so a report can
 * never come out with a missing introduction, definition or pole text.
 * Domains are given as { id, section } with section ids.
 */
export function checkTemplate(template: ReportTemplate, domains: { id: string; section: string }[]): void {
  for (const part of ["introduction", "howToRead", "summary"] as const) {
    if (blank(template[part]?.heading)) throw new TemplateError(`The ${part} has no heading.`);
    checkBlocks(template[part].paragraphs, `The ${part}`);
  }
  const sections = [...new Set(domains.map((d) => d.section))];
  for (const s of sections) {
    const style = SECTION_STYLE[s];
    if (!style) throw new TemplateError(`Section "${s}" has no chart style.`);
    const text = template.sections[s];
    if (!text) throw new TemplateError(`Section "${s}" has no introduction.`);
    checkBlocks(text.intro, `Section "${s}"`);
    const ids = domains.filter((d) => d.section === s).map((d) => d.id);
    const sameDomains = (order: string[]) => order.length === ids.length && [...order].sort().join() === [...ids].sort().join();
    if (style === "radar-and-bars" && !sameDomains(text.radarOrder ?? [])) {
      throw new TemplateError(`Section "${s}" radar order must list each of its domains once.`);
    }
    for (const key of ["pageOrder", "descriptionOrder"] as const) {
      if (text[key] && !sameDomains(text[key])) throw new TemplateError(`Section "${s}" ${key} must list each of its domains once.`);
    }
    for (const id of ids) {
      const t = template.domains[id];
      if (!t) throw new TemplateError(`Domain "${id}" is missing from the template.`);
      if (style === "radar-and-bars" && blank(t.description)) {
        throw new TemplateError(`Domain "${id}" needs a description.`);
      }
      if (style === "two-ended-bars" && (blank(t.low) || blank(t.high))) {
        throw new TemplateError(`Domain "${id}" needs low and high descriptions.`);
      }
    }
  }
}
