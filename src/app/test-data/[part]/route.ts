// TEMPORARY: hands the fake test data to the live database's loader
// (scripts/test-data/README.md). Used once, on this branch's free Deploy
// Preview, and removed before the branch is merged.
//
// Only a request carrying the one-time key gets anything: its SHA-256
// fingerprint is below, the key itself was never written down in the repo.
// Everything served is invented test data, built by the real scoring and
// report code.

import { createHash, timingSafeEqual } from "node:crypto";

import { coreBundle, releaseSnapshot } from "@/lib/test-data/bundle.ts";
import { buildTestDataPlan, stamp } from "@/lib/test-data/plan.ts";
import { renderReportPdf } from "@/lib/report/pdf.tsx";

const KEY_SHA256 = "4e77d96b3145e9a399374e3f02408ecab2ee463827f97805b524a930fe51c53d";

function allowed(key: string | null): boolean {
  if (!key) return false;
  const given = createHash("sha256").update(key).digest();
  return timingSafeEqual(given, Buffer.from(KEY_SHA256, "hex"));
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" },
  });

export async function GET(request: Request, ctx: RouteContext<"/test-data/[part]">) {
  if (!allowed(new URL(request.url).searchParams.get("key"))) return new Response("Not found", { status: 404 });
  const { part } = await ctx.params;
  const plan = buildTestDataPlan();
  if (part === "core") return json(coreBundle(plan));
  const m = /^release-(\d+)$/.exec(part);
  const a = m ? plan.assessments[Number(m[1]) - 1] : undefined;
  if (!a) return new Response("Not found", { status: 404 });
  const { designed } = releaseSnapshot(plan, a.id);
  const pdf = await renderReportPdf(designed);
  return json({
    assignment_id: a.id,
    release_id: a.releaseId,
    released_at: stamp(a.releasedAt),
    template_version: designed.templateVersion,
    snapshot: designed,
    pdf_base64: Buffer.from(pdf).toString("base64"),
  });
}
