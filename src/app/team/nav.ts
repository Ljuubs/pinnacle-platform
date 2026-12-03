// The links in the side menu of every team page.

import type { NavLink } from "../nav-links.tsx";

export const teamLinks = (isAdmin: boolean): NavLink[] => [
  { href: "/team", label: "Clients", group: "Program" },
  { href: "/team/cohorts", label: "Cohorts", group: "Program" },
  ...(isAdmin
    ? [
        { href: "/team/analytics", label: "Analytics", group: "Program" },
        { href: "/team/content", label: "Assessment content", group: "Settings" },
        { href: "/team/accounts", label: "Team and logins", group: "Settings" },
        { href: "/team/emails", label: "Emails", group: "Settings" },
      ]
    : []),
];
