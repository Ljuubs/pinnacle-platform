// Mock-up: an Admin opens a coach's dashboard from User access.
import { Frame } from "../../../frame.tsx";
import { adminLinks, CoachDashboard } from "../../ui.tsx";

export const metadata = { title: "Morgan Ellis (mock-up) · Pinnacle", robots: { index: false } };

export default function Page() {
  return (
    <Frame name="Mike Ljubsa" role="admin" links={adminLinks} full>
      <CoachDashboard viewer="admin" />
    </Frame>
  );
}
