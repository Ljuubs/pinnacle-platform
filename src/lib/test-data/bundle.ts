// The test-data plan as rows for each database table, in the shape the
// loader (scripts/test-data/load.sql) inserts. Pure: the released reports'
// PDFs are added separately (release.ts), because only the server renders them.

import { createHash, randomBytes } from "node:crypto";

import { designReport, type DesignedReport } from "../report/designed.ts";
import { templateFor } from "../report/template.ts";
import {
  ADMIN_PLACEHOLDER,
  EMAIL_NOTE,
  buildTestDataPlan,
  contentFingerprintText,
  LIBRARY_LABEL,
  plannedReportInput,
  stamp,
  testId,
  type PlannedAssessment,
  type TestDataPlan,
} from "./plan.ts";

const md5 = (text: string) => createHash("md5").update(text, "utf8").digest("hex");

/** Fingerprints of the content the plan was made from; the loader checks the live content against them. */
export function contentFingerprint() {
  const t = contentFingerprintText();
  return { domains: md5(t.domains), questions: md5(t.questions), narratives: md5(t.narratives) };
}

type Row = Record<string, unknown>;

export interface CoreBundle {
  fingerprint: ReturnType<typeof contentFingerprint>;
  questionSetVersion: number;
  libraryLabel: string;
  adminPlaceholder: string;
  users: Row[];
  identities: Row[];
  factors: Row[];
  tables: Record<string, Row[]>;
  /** Answers by assessment: question code to answer, and when it was saved. */
  answers: { assignment_id: string; code: string; answer: number; answered_at: string }[];
  releases: { assignment_id: string; release_id: string }[];
}

function emailRow(
  n: number,
  kind: "invitation" | "reminder" | "submitted" | "report_ready",
  to: { id: string; email: string; name: string },
  a: PlannedAssessment,
  causedBy: string,
  at: number,
): Row {
  return {
    id: testId("outbox", n),
    kind,
    to_user_id: to.id,
    to_email: to.email,
    to_name: to.name,
    assignment_id: a.id,
    client_name: a.clientName,
    assessment_kind: a.kind,
    due_on: a.dueOn,
    caused_by: causedBy,
    created_at: stamp(at),
    status: "sent",
    claimed_at: stamp(at + 1000),
    attempts: 1,
    sent_at: stamp(at + 2000),
    provider_message_id: null,
    note: EMAIL_NOTE,
  };
}

export function coreBundle(plan: TestDataPlan = buildTestDataPlan()): CoreBundle {
  const admin = { id: ADMIN_PLACEHOLDER, email: "ADMIN_EMAIL", name: "ADMIN_NAME" };
  const userById = new Map(plan.users.map((u) => [u.id, u]));
  const clientUser = new Map(plan.users.filter((u) => u.clientId).map((u) => [u.clientId!, u]));
  const recipient = (id: string) => {
    const u = userById.get(id)!;
    return { id: u.id, email: u.email, name: u.displayName };
  };

  const users = plan.users.map((u) => ({
    id: u.id,
    email: u.email,
    email_confirmed_at: stamp(u.confirmedAt),
    invited_at: stamp(u.invitedAt),
    last_sign_in_at: stamp(u.lastSignInAt),
    created_at: stamp(u.invitedAt),
    updated_at: stamp(u.lastSignInAt),
  }));
  const identities = plan.users.map((u, i) => ({
    id: testId("identity", i + 1),
    user_id: u.id,
    provider_id: u.id,
    identity_data: { sub: u.id, email: u.email, email_verified: true, phone_verified: false },
    provider: "email",
    last_sign_in_at: stamp(u.lastSignInAt),
    created_at: stamp(u.invitedAt),
    updated_at: stamp(u.lastSignInAt),
  }));
  // A made-up authenticator secret nobody holds: these logins have no password either.
  const factors = plan.users
    .filter((u) => u.twoFactor)
    .map((u, i) => ({
      id: testId("factor", i + 1),
      user_id: u.id,
      friendly_name: "Authenticator app",
      factor_type: "totp",
      status: "verified",
      created_at: stamp(u.confirmedAt + 2 * 60_000),
      updated_at: stamp(u.confirmedAt + 2 * 60_000),
      secret: randomBytes(20).toString("hex").toUpperCase().slice(0, 32),
    }));

  const clients: Row[] = [];
  const cohorts: Row[] = [];
  const members: Row[] = [];
  const campaigns: Row[] = [];
  const appUsers: Row[] = [];
  const coachClients: Row[] = [];
  const coachSections: Row[] = [];
  const loginEmails: Row[] = [];
  let loginEmailN = 0;

  for (const c of plan.cohorts) {
    cohorts.push({
      id: c.id,
      name: c.spec.name,
      starts_on: c.spec.startsOn,
      ends_on: c.spec.endsOn,
      created_by: ADMIN_PLACEHOLDER,
      created_at: stamp(c.createdAt),
    });
    for (const k of c.campaigns) {
      campaigns.push({
        id: k.id,
        cohort_id: c.id,
        kind: k.kind,
        question_set_id: "QUESTION_SET",
        due_on: k.dueOn,
        created_by: ADMIN_PLACEHOLDER,
        created_at: stamp(k.sentAt),
      });
    }
    appUsers.push({ user_id: c.coach.id, role: "coach", display_name: c.coach.displayName, client_id: null, created_at: stamp(c.coach.invitedAt) });
    loginEmails.push({
      id: testId("loginEmail", ++loginEmailN),
      kind: "login_invitation",
      to_email: c.coach.email,
      to_user_id: c.coach.id,
      requested_by: ADMIN_PLACEHOLDER,
      created_at: stamp(c.coach.invitedAt),
      status: "sent",
      note: EMAIL_NOTE,
    });
    for (const m of c.clients) {
      clients.push({ id: m.id, display_name: m.name, is_fake: true, created_at: stamp(m.addedAt - 60_000) });
      members.push({ cohort_id: c.id, client_id: m.id, added_by: ADMIN_PLACEHOLDER, added_at: stamp(m.addedAt) });
      appUsers.push({ user_id: m.user.id, role: "client", display_name: m.name, client_id: m.id, created_at: stamp(m.user.invitedAt) });
      loginEmails.push({
        id: testId("loginEmail", ++loginEmailN),
        kind: "login_invitation",
        to_email: m.user.email,
        to_user_id: m.user.id,
        requested_by: ADMIN_PLACEHOLDER,
        created_at: stamp(m.user.invitedAt),
        status: "sent",
        note: EMAIL_NOTE,
      });
      const assignedAt = c.campaigns[0].sentAt - 3600_000;
      coachClients.push({ coach_user_id: c.coach.id, client_id: m.id, assigned_by: ADMIN_PLACEHOLDER, assigned_at: stamp(assignedAt) });
      for (const s of c.spec.coach.sections) {
        coachSections.push({
          coach_user_id: c.coach.id,
          client_id: m.id,
          section_id: s,
          opened_by: ADMIN_PLACEHOLDER,
          opened_at: stamp(assignedAt + 60_000),
        });
      }
    }
  }

  const assignments: Row[] = [];
  const answers: CoreBundle["answers"] = [];
  const scores: Row[] = [];
  const outbox: Row[] = [];
  let outboxN = 0;
  for (const a of plan.assessments) {
    const cohort = plan.cohorts.find((c) => c.campaigns.some((k) => k.id === a.campaignId))!;
    const client = recipient(clientUser.get(a.clientId)!.id);
    assignments.push({
      id: a.id,
      subject_client_id: a.clientId,
      respondent_client_id: a.clientId,
      question_set_id: "QUESTION_SET",
      kind: a.kind,
      created_at: stamp(a.sentAt),
      completed_at: stamp(a.completedAt),
      campaign_id: a.campaignId,
    });
    for (const x of a.answers) {
      answers.push({ assignment_id: a.id, code: x.question, answer: x.answer, answered_at: stamp(a.answeredAt[x.question]) });
    }
    for (const s of a.submission.scores) {
      scores.push({ assignment_id: a.id, ...s, scored_at: stamp(a.completedAt) });
    }
    outbox.push(emailRow(++outboxN, "invitation", client, a, ADMIN_PLACEHOLDER, a.sentAt));
    for (const r of a.reminders) {
      outbox.push(emailRow(++outboxN, "reminder", client, a, r.byCoach ? cohort.coach.id : ADMIN_PLACEHOLDER, r.at));
    }
    outbox.push(emailRow(++outboxN, "submitted", admin, a, client.id, a.completedAt + 3000));
    outbox.push(emailRow(++outboxN, "submitted", recipient(cohort.coach.id), a, client.id, a.completedAt + 3000));
    outbox.push(emailRow(++outboxN, "report_ready", client, a, ADMIN_PLACEHOLDER, a.releasedAt + 2000));
  }

  return {
    fingerprint: contentFingerprint(),
    questionSetVersion: 1,
    libraryLabel: LIBRARY_LABEL,
    adminPlaceholder: ADMIN_PLACEHOLDER,
    users,
    identities,
    factors,
    tables: {
      clients,
      cohorts,
      cohort_members: members,
      campaigns,
      app_users: appUsers,
      coach_clients: coachClients,
      coach_sections: coachSections,
      login_emails: loginEmails,
      assignments,
      domain_scores: scores,
      email_outbox: outbox,
    },
    answers,
    releases: plan.assessments.map((a) => ({ assignment_id: a.id, release_id: a.releaseId })),
  };
}

/** The release of one planned assessment, without its PDF: the frozen report data and dates. */
export function releaseSnapshot(plan: TestDataPlan, assignmentId: string): { assessment: PlannedAssessment; designed: DesignedReport } {
  const a = plan.assessments.find((x) => x.id === assignmentId);
  if (!a) throw new Error("No such planned assessment.");
  const designed = designReport(plannedReportInput(plan, a), templateFor(a.kind));
  return { assessment: a, designed };
}
