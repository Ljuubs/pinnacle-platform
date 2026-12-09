// A coach or therapist's own dashboard, where they land when they sign in
// (Mike, 8 Dec 2026). Admins have the Clients page instead, and open any
// coach's dashboard from User access.

import { redirect } from "next/navigation";
import { Suspense } from "react";

import { requireTeam } from "@/lib/server/session.ts";
import { getDashboard } from "@/lib/server/team.ts";

import { Frame, Loading } from "../../frame.tsx";
import { teamLinks } from "../nav.ts";
import { CoachDashboard } from "./ui.tsx";

export const metadata = { title: "Dashboard · Pinnacle" };

type Params = Promise<{ cohort?: string | string[]; show?: string | string[] }>;
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

async function Home({ searchParams }: { searchParams: Params }) {
  const session = await requireTeam();
  if (session.role !== "coach") redirect("/team");
  const [d, params] = await Promise.all([getDashboard(session.userId), searchParams]);
  return (
    <Frame name={session.displayName ?? session.email} role={session.role} links={teamLinks(false)} full>
      <CoachDashboard d={d} viewerId={session.userId} base="/team/dashboard" filters={{ cohort: one(params.cohort), show: one(params.show) }} />
    </Frame>
  );
}

export default function DashboardPage({ searchParams }: PageProps<"/team/dashboard">) {
  return (
    <Suspense fallback={<Loading />}>
      <Home searchParams={searchParams} />
    </Suspense>
  );
}
