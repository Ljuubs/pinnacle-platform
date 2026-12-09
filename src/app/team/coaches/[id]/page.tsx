// Admins: a coach or therapist's dashboard, opened from User access (Mike,
// 8 Dec 2026): their caseload, messages and work with Pinnacle clients.

import { Suspense } from "react";

import { requireAdmin } from "@/lib/server/session.ts";
import { getDashboard } from "@/lib/server/team.ts";

import { Frame, Loading } from "../../../frame.tsx";
import { CoachDashboard } from "../../dashboard/ui.tsx";
import { teamLinks } from "../../nav.ts";

export const metadata = { title: "Coach dashboard · Pinnacle" };

type Search = Promise<{ cohort?: string | string[]; show?: string | string[] }>;
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

async function View({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Search }) {
  const [session, { id }, search] = await Promise.all([requireAdmin(), params, searchParams]);
  const d = await getDashboard(id);
  return (
    <Frame name={session.displayName ?? session.email} role={session.role} links={teamLinks(true)} full>
      <CoachDashboard d={d} viewerId={session.userId} base={`/team/coaches/${id}`} filters={{ cohort: one(search.cohort), show: one(search.show) }} />
    </Frame>
  );
}

export default function Page({ params, searchParams }: PageProps<"/team/coaches/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <View params={params} searchParams={searchParams} />
    </Suspense>
  );
}
