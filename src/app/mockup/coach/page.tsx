// Mock-up: what a coach or therapist sees when they sign in.
import { Frame } from "../../frame.tsx";
import { COACH } from "../data.ts";
import { coachLinks, CoachDashboard } from "../ui.tsx";

export const metadata = { title: "My dashboard (mock-up) · Pinnacle", robots: { index: false } };

export default function Page() {
  return (
    <Frame name={COACH.name} role="coach" links={coachLinks} full>
      <CoachDashboard viewer="coach" />
    </Frame>
  );
}
