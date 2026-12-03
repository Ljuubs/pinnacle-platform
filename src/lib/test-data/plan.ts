// Fake test data for browsing the dashboard: three past Summit cohorts of six
// invented clients each, every client through the whole journey (login
// invitation, pre-program survey, report release, post-program survey,
// report release, with the emails each step records).
//
// Pure and deterministic: the same plan every time, so the loader and the
// release files always agree. Scores come from the real scoring engine
// (buildSubmission) and reports from the real report builder, exactly as
// when a client submits and an Admin releases on the live site.
//
// Every row the plan creates has an id starting "5eed", so the removal
// script can find it all again (scripts/test-data/remove.sql).

import questionFile from "../../../content/questions-current.json" with { type: "json" };
import narrativeFile from "../../../content/narratives-v17.json" with { type: "json" };

import {
  buildReport,
  buildSubmission,
  pairReports,
  type AnswerRow,
  type Content,
  type DomainScoreRow,
  type PlainReport,
  type Submission,
} from "../assessments/build.ts";
import { NARRATIVE_LIBRARY, slug } from "../content/migration.ts";
import type { Answer, Domain, NarrativeLibrary, Question } from "../scoring/index.ts";

// ---------------------------------------------------------------- ids

/** Every test-data id starts with this, so it can always be found and removed. */
export const TEST_DATA_ID_PREFIX = "5eed";

const KIND = {
  client: "01",
  cohort: "02",
  campaign: "03",
  assignment: "04",
  user: "05",
  release: "06",
  outbox: "07",
  loginEmail: "08",
  identity: "09",
  factor: "0a",
} as const;

export function testId(kind: keyof typeof KIND, n: number): string {
  return `${TEST_DATA_ID_PREFIX}${KIND[kind]}00-0000-4000-8000-${String(n).padStart(12, "0")}`;
}

/** Stands in for the live site's Admin (Mike); the loader puts the real id in its place. */
export const ADMIN_PLACEHOLDER = `${TEST_DATA_ID_PREFIX}ff00-0000-4000-8000-000000000000`;

/** Written on every recorded email, so no one mistakes it for one that went out. */
export const EMAIL_NOTE = "Test data: recorded only. No email was sent.";

// ---------------------------------------------------------------- content

const fileQuestions = questionFile.questions as Question[];
const fileDomains = narrativeFile.domains as Domain[];
const fileLibrary = narrativeFile.narratives as NarrativeLibrary;

/** The current content (question set version 1, narratives 17.0) as database-shaped rows. */
export function fileContent(): Content {
  const sectionNames: string[] = [];
  for (const d of fileDomains) if (!sectionNames.includes(d.section)) sectionNames.push(d.section);
  return {
    sections: sectionNames.map((name, i) => ({ id: slug(name), name, position: i + 1 })),
    domains: fileDomains.map((d, i) => ({
      id: d.id,
      name: d.name,
      section_id: slug(d.section),
      position: i + 1,
      high_score_is_healthy: d.high_score_is_healthy,
    })),
    // The question's code stands in for its database id; the loader swaps
    // each code for the live question's id.
    questions: fileQuestions.map((q, i) => ({
      id: q.id,
      code: q.id,
      domain_id: q.domain,
      position: i + 1,
      text: q.text,
      reverse_scored: q.reverse_scored,
    })),
    narratives: fileDomains.flatMap((d) => fileLibrary[d.id].map((body, i) => ({ domain_id: d.id, score_range: i + 1, body }))),
  };
}

export const LIBRARY_LABEL = `${NARRATIVE_LIBRARY.name} v${NARRATIVE_LIBRARY.version}`;

/**
 * The content the plan was made from, written out line by line. The loader
 * builds the same text from the live database and refuses to load if they
 * differ (a renamed domain, an edited question or another narrative library
 * would make the reports disagree with what the live site would show).
 */
export function contentFingerprintText(content: Content = fileContent()): { domains: string; questions: string; narratives: string } {
  const section = new Map(content.sections.map((s) => [s.id, s]));
  const domains = [...content.domains].sort(
    (a, b) => section.get(a.section_id)!.position - section.get(b.section_id)!.position || a.position - b.position,
  );
  const domainOrder = new Map(domains.map((d, i) => [d.id, i]));
  return {
    domains: domains
      .map((d) => [d.id, d.name, d.section_id, section.get(d.section_id)!.name, String(d.high_score_is_healthy)].join("|"))
      .join("\n"),
    questions: [...content.questions]
      .sort((a, b) => a.position - b.position)
      .map((q) => [q.code, q.domain_id, q.text, String(q.reverse_scored)].join("|"))
      .join("\n"),
    narratives: [...content.narratives]
      .sort((a, b) => domainOrder.get(a.domain_id)! - domainOrder.get(b.domain_id)! || a.score_range - b.score_range)
      .map((n) => [n.domain_id, String(n.score_range), n.body].join("|"))
      .join("\n"),
  };
}

// ---------------------------------------------------------------- randomness

/** A small seeded random number generator (mulberry32), so the plan never changes. */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(r: () => number): number {
  const u = Math.max(r(), 1e-9);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

// ---------------------------------------------------------------- dates

const DAY = 24 * 60 * 60 * 1000;

/** A UTC time on a date ("2026-02-09", 15.5 = 15:30). */
function at(date: string, hours: number): number {
  return Date.parse(`${date}T00:00:00Z`) + Math.round(hours * 60) * 60 * 1000;
}

/** As Supabase returns a timestamp: 2026-02-09T15:30:00+00:00. */
export function stamp(ms: number): string {
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, "+00:00");
}

const dateOnly = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** The next working-hours moment (10:00 to 17:00 UTC) on or after ms, plus a little. */
function workingHours(ms: number, r: () => number): number {
  const d = new Date(ms);
  const day = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const hour = (ms - day) / (60 * 60 * 1000);
  const start = hour < 10 ? day + 10 * 3600_000 : hour > 16.5 ? day + DAY + 10 * 3600_000 : ms;
  return Math.round(start / 60_000) * 60_000 + Math.round(r() * 5 * 60) * 60_000;
}

// ---------------------------------------------------------------- people and cohorts

interface CohortSpec {
  name: string;
  startsOn: string;
  endsOn: string;
  createdOn: string;
  preSent: string;
  preDue: string;
  postSent: string;
  postDue: string;
  /** How much the group's scores move between pre and post, on the 1 to 5 scale. */
  effect: number;
  coach: { name: string; email: string; sections: string[] };
  clients: [string, string][];
}

const COHORTS: CohortSpec[] = [
  {
    name: "Summit March 2026 (fake)",
    startsOn: "2026-03-16",
    endsOn: "2026-03-22",
    createdOn: "2026-01-26",
    preSent: "2026-02-09",
    preDue: "2026-03-06",
    postSent: "2026-04-27",
    postDue: "2026-05-15",
    effect: 0.55,
    coach: { name: "Elena Marsh (fake)", email: "elena.marsh@example.com", sections: ["attachment", "psychological-health"] },
    clients: [
      ["Imogen", "Ashdale"],
      ["Marcus", "Thorne-Ellis"],
      ["Priyanka", "Venn"],
      ["Callum", "Rhodesby"],
      ["Sofia", "Marchetti-Lowe"],
      ["Daniel", "Okafor-Hayes"],
    ],
  },
  {
    name: "Summit June 2026 (fake)",
    startsOn: "2026-06-08",
    endsOn: "2026-06-14",
    createdOn: "2026-04-20",
    preSent: "2026-05-04",
    preDue: "2026-05-29",
    postSent: "2026-07-20",
    postDue: "2026-08-07",
    effect: 0.35,
    coach: {
      name: "Tobias Reyne (fake)",
      email: "tobias.reyne@example.com",
      sections: ["outer-leadership", "inner-leadership", "attachment", "psychological-health"],
    },
    clients: [
      ["Eleanor", "Whitcombe"],
      ["Rafael", "Quintero"],
      ["Annika", "Sorvik"],
      ["Theo", "Lindqvist-Brand"],
      ["Maya", "Castellane"],
      ["Jonah", "Pettigrew"],
    ],
  },
  {
    name: "Summit September 2026 (fake)",
    startsOn: "2026-09-14",
    endsOn: "2026-09-20",
    createdOn: "2026-07-27",
    preSent: "2026-08-10",
    preDue: "2026-09-04",
    postSent: "2026-10-26",
    postDue: "2026-11-13",
    effect: 0.65,
    coach: { name: "Clara Whitfield (fake)", email: "clara.whitfield@example.com", sections: [] },
    clients: [
      ["Beatrix", "Holloway"],
      ["Kenji", "Arakawa-Moss"],
      ["Lucia", "Fernhill"],
      ["Oliver", "Stanmore"],
      ["Naomi", "Achterberg"],
      ["Samuel", "Drayfield"],
    ],
  },
];

/**
 * Each client's general level on the 1 to 5 scale (before the immersion).
 * A spread from low to high, so every score range appears somewhere.
 */
const BASE_LEVELS = [
  [2.1, 3.4, 2.9, 3.9, 2.6, 3.1],
  [3.0, 1.8, 3.6, 2.7, 4.1, 3.2],
  [2.5, 3.3, 3.8, 2.2, 2.9, 3.5],
];

/** The client in each campaign who submits late, after two reminders. */
const LATE = { pre: [3, 1, 5], post: [4, 0, 2] };

/** Clients who switched on two-factor login (it is offered to clients, not required). */
const CLIENT_TWO_FACTOR = new Set(["0-1", "1-4", "2-3"]);

// ---------------------------------------------------------------- the plan's shape

export interface PlannedUser {
  id: string;
  email: string;
  displayName: string;
  role: "coach" | "client";
  clientId: string | null;
  invitedAt: number;
  confirmedAt: number;
  lastSignInAt: number;
  twoFactor: boolean;
}

export interface PlannedAssessment {
  id: string;
  n: number;
  clientId: string;
  clientName: string;
  campaignId: string;
  kind: "pre" | "post";
  dueOn: string;
  sentAt: number;
  /** When each answer was last saved, by question code (autosave). */
  answeredAt: Record<string, number>;
  completedAt: number;
  answers: Answer[];
  submission: Submission;
  releasedAt: number;
  releaseId: string;
  reminders: { at: number; byCoach: boolean }[];
}

export interface PlannedCohort {
  id: string;
  spec: CohortSpec;
  createdAt: number;
  coach: PlannedUser;
  campaigns: { id: string; kind: "pre" | "post"; dueOn: string; sentAt: number }[];
  clients: { id: string; name: string; addedAt: number; user: PlannedUser }[];
}

export interface TestDataPlan {
  cohorts: PlannedCohort[];
  users: PlannedUser[];
  assessments: PlannedAssessment[];
}

// ---------------------------------------------------------------- answers

const DOMAIN_BY_ID = new Map(fileDomains.map((d) => [d.id, d]));

function plannedAnswers(levels: Map<string, number>, r: () => number): Answer[] {
  return fileQuestions.map((q) => {
    const mean = levels.get(q.domain)!;
    return { question: q.id, answer: clamp(Math.round(mean + gaussian(r) * 0.6), 1, 5) };
  });
}

// ---------------------------------------------------------------- building the plan

export function buildTestDataPlan(content: Content = fileContent()): TestDataPlan {
  const cohorts: PlannedCohort[] = [];
  const users: PlannedUser[] = [];
  const assessments: PlannedAssessment[] = [];
  let userN = 0;
  let assessmentN = 0;
  const domainIds = fileDomains.map((d) => d.id);

  COHORTS.forEach((spec, ci) => {
    const r = random(1000 + ci);
    const createdAt = at(spec.createdOn, 14 + r() * 3);
    const preSentAt = at(spec.preSent, 15 + r());
    const postSentAt = at(spec.postSent, 15 + r());
    const coachUser: PlannedUser = {
      id: testId("user", ++userN),
      email: spec.coach.email,
      displayName: spec.coach.name,
      role: "coach",
      clientId: null,
      invitedAt: createdAt + 2 * 3600_000,
      confirmedAt: createdAt + 20 * 3600_000,
      lastSignInAt: at(spec.postDue, 24 * 6 + 11),
      twoFactor: true,
    };
    users.push(coachUser);
    const cohort: PlannedCohort = {
      id: testId("cohort", ci + 1),
      spec,
      createdAt,
      coach: coachUser,
      campaigns: [
        { id: testId("campaign", ci * 2 + 1), kind: "pre", dueOn: spec.preDue, sentAt: preSentAt },
        { id: testId("campaign", ci * 2 + 2), kind: "post", dueOn: spec.postDue, sentAt: postSentAt },
      ],
      clients: [],
    };
    cohorts.push(cohort);

    spec.clients.forEach(([first, last], k) => {
      const clientN = ci * 6 + k + 1;
      const clientId = testId("client", clientN);
      const name = `${first} ${last} (fake)`;
      const addedAt = createdAt + (k + 1) * 11 * 60_000 + DAY;
      const user: PlannedUser = {
        id: testId("user", ++userN),
        email: `${first}.${last}`.toLowerCase().replace(/[^a-z.-]/g, "") + "@example.com",
        displayName: name,
        role: "client",
        clientId,
        invitedAt: addedAt + 3 * 60_000,
        confirmedAt: 0,
        lastSignInAt: 0,
        twoFactor: CLIENT_TWO_FACTOR.has(`${ci}-${k}`),
      };
      users.push(user);
      cohort.clients.push({ id: clientId, name, addedAt, user });

      // The client's levels before the immersion, and the change after it.
      const cr = random(5000 + clientN);
      const base = BASE_LEVELS[ci][k];
      const pre = new Map<string, number>();
      const post = new Map<string, number>();
      for (const id of domainIds) {
        const healthyHigh = DOMAIN_BY_ID.get(id)!.high_score_is_healthy;
        // Neuroticism runs the other way: a calmer client scores lower.
        const start = clamp((healthyHigh ? base : 6 - base) + gaussian(cr) * 0.55, 1.05, 4.95);
        const move = spec.effect * (0.3 + cr() * 1.1) + gaussian(cr) * 0.25;
        pre.set(id, start);
        post.set(id, clamp(start + (healthyHigh ? move : -move), 1.05, 4.95));
      }

      for (const campaign of cohort.campaigns) {
        const late = LATE[campaign.kind][ci] === k;
        const due = at(campaign.dueOn, 23.99);
        const span = (due - campaign.sentAt) / DAY;
        // Most clients answer well before the due date; one is late.
        const submitDays = late ? span + 1 + cr() * 3 : 1.5 + cr() * (span - 5) * (k / 6 + 0.2);
        const completedAt = campaign.sentAt + Math.round(submitDays * DAY / 60_000) * 60_000;
        const sittingStart = completedAt - Math.round((cr() < 0.5 ? 0.2 : 1 + cr() * 2) * DAY / 60_000) * 60_000;
        const answers = plannedAnswers(campaign.kind === "pre" ? pre : post, cr);
        const answeredAt: Record<string, number> = {};
        const split = 20 + Math.floor(cr() * 40);
        answers.forEach((a, i) => {
          const sitting = i < split ? sittingStart : completedAt - (answers.length - i) * 25_000 - 60_000;
          answeredAt[a.question] = i < split ? sitting + i * 25_000 : sitting;
        });
        const reminders: { at: number; byCoach: boolean }[] = [];
        const first = at(campaign.dueOn, -3 * 24 + 16);
        const second = at(campaign.dueOn, 24 + 16);
        if (completedAt > first) reminders.push({ at: first + k * 4 * 60_000, byCoach: ci === 1 });
        if (completedAt > second) reminders.push({ at: second + k * 4 * 60_000, byCoach: false });
        const releasedAt = workingHours(completedAt + (campaign.kind === "pre" ? 1 : 2 + cr() * 3) * DAY, cr);
        const n = ++assessmentN;
        assessments.push({
          id: testId("assignment", n),
          n,
          clientId,
          clientName: name,
          campaignId: campaign.id,
          kind: campaign.kind,
          dueOn: campaign.dueOn,
          sentAt: campaign.sentAt + (k + 1) * 1000,
          answeredAt,
          completedAt,
          answers,
          submission: buildSubmission(content, answers),
          releasedAt,
          releaseId: testId("release", n),
          reminders,
        });
      }

      const mine = assessments.filter((a) => a.clientId === clientId);
      user.confirmedAt = user.invitedAt + Math.round((2 + cr() * 30) * 60) * 60_000;
      // Last seen reading their post-program report.
      user.lastSignInAt = mine[1].releasedAt + Math.round((3 + cr() * 40) * 60) * 60_000;
      if (user.confirmedAt > mine[0].answeredAt[fileQuestions[0].id]) {
        throw new Error(`${name} answered before setting a password.`);
      }
    });
  });

  return { cohorts, users, assessments };
}

// ---------------------------------------------------------------- reports

/** The plain (checked) report of a planned assessment, built from its own answers and scores. */
export function plannedReport(a: PlannedAssessment, content: Content = fileContent()): PlainReport {
  const answerRows: AnswerRow[] = a.submission.answers;
  const scoreRows: DomainScoreRow[] = a.submission.scores;
  return buildReport(content, answerRows, scoreRows);
}

/** What the release step builds the designed report from, as getReport would on the live site. */
export function plannedReportInput(plan: TestDataPlan, a: PlannedAssessment, content: Content = fileContent()) {
  const own = plannedReport(a, content);
  const base = {
    ...own,
    clientName: a.clientName,
    kind: a.kind,
    completedAt: stamp(a.completedAt),
    libraryVersion: LIBRARY_LABEL,
    complete: true,
  };
  if (a.kind === "pre") return base;
  const pre = plan.assessments.find((p) => p.clientId === a.clientId && p.kind === "pre")!;
  return { ...base, paired: pairReports(own, plannedReport(pre, content)) };
}

export { dateOnly };
