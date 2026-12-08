// Admins: one client, as the coach or therapist whose dashboard they opened
// sees them (with the Admin's own name on what they write).

import { notFound } from "next/navigation";
import { Suspense } from "react";

import { requireAdmin } from "@/lib/server/session.ts";
import { teamDirectory } from "@/lib/server/team.ts";

import { Frame, Loading } from "../../../../../frame.tsx";
import { CoachClientView } from "../../../../dashboard/client-view.tsx";
import { teamLinks } from "../../../../nav.ts";

export const metadata = { title: "Client · Pinnacle" };

async function View({ params }: { params: Promise<{ id: string; clientId: string }> }) {
  const [session, { id, clientId }] = await Promise.all([requireAdmin(), params]);
  const coach = (await teamDirectory()).find((p) => p.userId === id && p.role === "coach");
  if (!coach) notFound();
  return (
    <Frame name={session.displayName ?? session.email} role={session.role} links={teamLinks(true)} full>
      <CoachClientView clientId={clientId} coach={coach} viewer={session} base={`/team/coaches/${id}`} />
    </Frame>
  );
}

export default function Page({ params }: PageProps<"/team/coaches/[id]/clients/[clientId]">) {
  return (
    <Suspense fallback={<Loading />}>
      <View params={params} />
    </Suspense>
  );
}
