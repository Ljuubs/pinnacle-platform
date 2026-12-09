// One client, inside a coach or therapist's own dashboard.

import { redirect } from "next/navigation";
import { Suspense } from "react";

import { requireTeam } from "@/lib/server/session.ts";

import { Frame, Loading } from "../../../../frame.tsx";
import { teamLinks } from "../../../nav.ts";
import { CoachClientView } from "../../client-view.tsx";

export const metadata = { title: "Client · Pinnacle" };

async function View({ params }: { params: Promise<{ id: string }> }) {
  const [session, { id }] = await Promise.all([requireTeam(), params]);
  if (session.role !== "coach") redirect(`/team/clients/${id}`);
  return (
    <Frame name={session.displayName ?? session.email} role={session.role} links={teamLinks(false)} full>
      <CoachClientView
        clientId={id}
        coach={{ userId: session.userId, name: session.displayName ?? session.email }}
        viewer={session}
        base="/team/dashboard"
      />
    </Frame>
  );
}

export default function Page({ params }: PageProps<"/team/dashboard/clients/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <View params={params} />
    </Suspense>
  );
}
