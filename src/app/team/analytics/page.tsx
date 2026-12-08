// Admins only: how clients as a group move on each domain from the pre- to
// the post-program assessment. Group averages only; no client is named.
// Only clients who submitted both assessments of a cohort count.

import { Suspense } from "react";

import { getAnalytics } from "@/lib/server/analytics.ts";
import { requireAdmin } from "@/lib/server/session.ts";

import { Frame, Loading } from "../../frame.tsx";
import { teamLinks } from "../nav.ts";
import { AnalyticsView } from "./view.tsx";

export const metadata = { title: "Analytics · Pinnacle" };

type Params = Promise<{ a?: string | string[]; b?: string | string[]; view?: string | string[] }>;
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

async function AnalyticsHome({ searchParams }: { searchParams: Params }) {
  const session = await requireAdmin();
  const [data, params] = await Promise.all([getAnalytics(), searchParams]);
  // ?view=<cohort> is the address before the 8 Dec 2026 redesign; still honoured.
  const a = one(params.a) ?? one(params.view);
  return (
    <Frame name={session.displayName ?? session.email} role={session.role} links={teamLinks(true)} full>
      <AnalyticsView data={data} a={a} b={one(params.b)} />
    </Frame>
  );
}

export default function AnalyticsPage({ searchParams }: PageProps<"/team/analytics">) {
  return (
    <Suspense fallback={<Loading />}>
      <AnalyticsHome searchParams={searchParams} />
    </Suspense>
  );
}
