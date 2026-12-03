// Checks on the fake test data plan (pure; no database).

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { narrativeFor } from "../scoring/index.ts";
import { coreBundle, releaseSnapshot } from "./bundle.ts";
import { buildTestDataPlan, fileContent, plannedReport, TEST_DATA_ID_PREFIX } from "./plan.ts";

const plan = buildTestDataPlan();

describe("fake test data plan", () => {
  test("three cohorts of six invented clients, each with a pre- and a post-program assessment", () => {
    assert.equal(plan.cohorts.length, 3);
    assert.ok(plan.cohorts.every((c) => c.clients.length === 6 && c.spec.name.endsWith("(fake)")));
    assert.equal(plan.assessments.length, 36);
    for (const c of plan.cohorts.flatMap((x) => x.clients)) {
      assert.ok(c.name.endsWith(" (fake)"));
      assert.deepEqual(plan.assessments.filter((a) => a.clientId === c.id).map((a) => a.kind), ["pre", "post"]);
    }
  });

  test("the same plan every time", () => {
    const again = buildTestDataPlan();
    assert.deepEqual(
      again.assessments.map((a) => [a.id, a.answers, a.completedAt, a.releasedAt]),
      plan.assessments.map((a) => [a.id, a.answers, a.completedAt, a.releasedAt]),
    );
  });

  test("every id starts 5eed, and every address is an example.com one (or the Admin's)", () => {
    const bundle = coreBundle(plan);
    const ids = [
      ...bundle.users.map((u) => u.id),
      ...Object.values(bundle.tables).flatMap((rows) => rows.map((r) => r.id).filter(Boolean)),
    ] as string[];
    assert.ok(ids.length > 200);
    assert.ok(ids.every((id) => id.startsWith(TEST_DATA_ID_PREFIX)));
    assert.ok(bundle.users.every((u) => String(u.email).endsWith("@example.com")));
    const outbox = bundle.tables.email_outbox;
    assert.ok(outbox.every((e) => e.to_email === "ADMIN_EMAIL" || String(e.to_email).endsWith("@example.com")));
    assert.ok(outbox.every((e) => e.status === "sent" && String(e.note).startsWith("Test data")));
  });

  test("scores come from the scoring engine; each narrative matches its score range; all five ranges appear", () => {
    const content = fileContent();
    const library: Record<string, string[]> = {};
    for (const n of content.narratives) (library[n.domain_id] ??= [])[n.score_range - 1] = n.body;
    const ranges = new Set<number>();
    for (const a of plan.assessments) {
      const report = plannedReport(a, content); // refuses scores that disagree with the answers
      for (const d of report.sections.flatMap((s) => s.domains)) {
        ranges.add(d.range);
        assert.equal(d.narrative, narrativeFor(library, d.id, d.range));
      }
    }
    assert.deepEqual([...ranges].sort(), [1, 2, 3, 4, 5]);
  });

  test("post-program reports carry the pre-program scores; narratives follow the post score", () => {
    for (const a of plan.assessments.filter((x) => x.kind === "post")) {
      const { designed } = releaseSnapshot(plan, a.id);
      assert.equal(designed.comparison, true);
      const pre = plannedReport(plan.assessments.find((p) => p.clientId === a.clientId && p.kind === "pre")!);
      const preScore = new Map(pre.sections.flatMap((s) => s.domains).map((d) => [d.id, d.displayScore]));
      for (const d of designed.sections.flatMap((s) => s.domains)) {
        assert.equal(d.pre?.displayScore, preScore.get(d.id));
      }
    }
  });

  test("the story runs in order: invited, sent, answered, submitted, released; pre before post", () => {
    for (const c of plan.cohorts) {
      for (const m of c.clients) {
        const [pre, post] = plan.assessments.filter((a) => a.clientId === m.id);
        assert.ok(m.user.invitedAt < m.user.confirmedAt);
        for (const a of [pre, post]) {
          const answered = Object.values(a.answeredAt);
          assert.ok(a.sentAt < Math.min(...answered), `${a.clientName} ${a.kind} answered before it was sent`);
          assert.ok(Math.max(...answered) < a.completedAt);
          assert.ok(a.completedAt < a.releasedAt);
          assert.ok(a.reminders.every((r) => r.at > a.sentAt && r.at < a.completedAt));
        }
        assert.ok(m.user.confirmedAt < Math.min(...Object.values(pre.answeredAt)));
        assert.ok(pre.releasedAt < post.sentAt);
        assert.ok(post.releasedAt < m.user.lastSignInAt);
        assert.ok(m.user.lastSignInAt < Date.parse("2026-12-03T00:00:00Z"));
      }
    }
  });
});
