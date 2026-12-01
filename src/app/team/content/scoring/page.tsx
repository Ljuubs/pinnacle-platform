// Admins only: the scoring settings, shown and not changed here (Mike, 1 Dec
// 2026: no formula switch until Pinnacle wants one). Everything on this page
// comes from the scoring engine itself, so it always says what the code does.

import Link from "next/link";
import { Suspense } from "react";

import { rangeLabel } from "@/lib/content/builder.ts";
import { CURRENT_FORMULA, EVOLVE_LEGACY, SCALE_MAX, SCALE_MIN, type ScoreRange } from "@/lib/scoring/index.ts";
import { requireAdmin } from "@/lib/server/session.ts";

import { Frame, Loading } from "../../../frame.tsx";
import { teamLinks } from "../../nav.ts";

export const metadata = { title: "Scoring settings · Pinnacle" };

const heading = "mb-4 border-b border-pinnacle-gray-blue/40 pb-2 text-2xl font-light";

function Scoring() {
  const ranges: ScoreRange[] = [1, 2, 3, 4, 5];
  return (
    <>
      <section className="mb-12">
        <h2 className={heading}>Formula</h2>
        <p className="mb-2">Domain score = {CURRENT_FORMULA.description}</p>
        <p className="mb-4 text-sm text-pinnacle-gray-blue">
          Recorded on every stored score as &ldquo;{CURRENT_FORMULA.version}&rdquo;. All {SCALE_MIN}s give 0, all 3s give 50,
          all {SCALE_MAX}s give 100. Evolve used {EVOLVE_LEGACY.description}, where the lowest possible score was 20.
        </p>
        <p className="text-sm text-pinnacle-gray-blue">
          Raw answers are kept for good, so every score can be worked out again under another formula if Pinnacle ever
          decides to change it. Changing the formula is a developer step today, by Pinnacle&rsquo;s choice.
        </p>
      </section>

      <section className="mb-12">
        <h2 className={heading}>Score ranges</h2>
        <table className="mb-4 w-full text-left text-sm">
          <tbody>
            {ranges.map((r) => (
              <tr key={r} className="border-t border-pinnacle-gray-blue/20">
                <td className="py-2 pr-3 text-pinnacle-gray-blue">Range {r}</td>
                <td className="py-2">Score {rangeLabel(r).toLowerCase()}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-sm text-pinnacle-gray-blue">
          The range, and so the narrative, is chosen from the exact score. Scores are shown to one decimal place, halves
          rounding up (6.25 shows as 6.3). Each domain has one narrative per range in the library in use.
        </p>
      </section>

      <section>
        <h2 className={heading}>Answer scale</h2>
        <p className="mb-2">
          {SCALE_MIN} (strongly disagree) to {SCALE_MAX} (strongly agree). Labels for 2 to 4 are not shown until confirmed.
        </p>
        <p className="text-sm text-pinnacle-gray-blue">
          A question marked &ldquo;reverse scored&rdquo; in its question set has its answer flipped before scoring
          ({SCALE_MAX} counts as {SCALE_MIN}, 4 as 2). None are reverse scored in version 1.
        </p>
      </section>
    </>
  );
}

async function ScoringFrame() {
  const session = await requireAdmin();
  return (
    <Frame name={session.displayName ?? session.email} role={session.role} links={teamLinks(true)}>
      <p className="mb-2 text-sm">
        <Link href="/team/content" className="underline underline-offset-4">
          Assessment content
        </Link>
      </p>
      <h1 className="mb-8 text-3xl font-light">Scoring settings</h1>
      <Scoring />
    </Frame>
  );
}

export default function ScoringPage() {
  return (
    <Suspense fallback={<Loading />}>
      <ScoringFrame />
    </Suspense>
  );
}
