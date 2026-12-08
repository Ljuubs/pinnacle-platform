// Mock-up: one client inside a coach's dashboard.
import { notFound } from "next/navigation";

import { Frame } from "../../../../frame.tsx";
import { CoachClientView } from "../../../client-view.tsx";
import { CLIENTS, COACH } from "../../../data.ts";
import { coachLinks } from "../../../ui.tsx";

export const metadata = { title: "Client (mock-up) · Pinnacle", robots: { index: false } };

export function generateStaticParams() {
  return CLIENTS.map((c) => ({ slug: c.slug }));
}

export default async function Page({ params }: PageProps<"/mockup/coach/clients/[slug]">) {
  const { slug } = await params;
  const c = CLIENTS.find((x) => x.slug === slug);
  if (!c) notFound();
  void COACH;
  return (
    <Frame name={COACH.name} role="coach" links={coachLinks} full>
      <CoachClientView c={c} viewer="coach" />
    </Frame>
  );
}
