// The links in the side menu of every team page. A coach or therapist starts
// at their own dashboard (Mike, 8 Dec 2026); everyone on the team has
// Messages.

import type { NavLink } from "../nav-links.tsx";

export const teamLinks = (isAdmin: boolean): NavLink[] =>
  isAdmin
    ? [
        { href: "/team", label: "Clients", group: "Program" },
        { href: "/team/cohorts", label: "Cohorts", group: "Program" },
        { href: "/team/analytics", label: "Analytics", group: "Program" },
        { href: "/team/messages", label: "Messages", group: "Program" },
        { href: "/team/content", label: "Assessment content", group: "Settings" },
        { href: "/team/accounts", label: "User access", group: "Settings" },
        { href: "/team/emails", label: "Emails", group: "Settings" },
      ]
    : [
        { href: "/team/dashboard", label: "Dashboard", group: "Program" },
        { href: "/team", label: "Clients", group: "Program" },
        { href: "/team/cohorts", label: "Cohorts", group: "Program" },
        { href: "/team/messages", label: "Messages", group: "Program" },
      ];
