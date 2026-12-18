// The links in the side menu of every team page. A coach or therapist starts
// at their own dashboard (Mike, 8 Dec 2026); everyone on the team has
// Messages. Each link has a small line icon (menu restyle, 18 Dec 2026).

import type { NavLink } from "../nav-links.tsx";

export const teamLinks = (isAdmin: boolean): NavLink[] =>
  isAdmin
    ? [
        { href: "/team", label: "Clients", group: "Program", icon: "clients" },
        { href: "/team/cohorts", label: "Cohorts", group: "Program", icon: "cohorts" },
        { href: "/team/analytics", label: "Analytics", group: "Program", icon: "analytics" },
        { href: "/team/messages", label: "Messages", group: "Program", icon: "messages" },
        { href: "/team/content", label: "Assessment content", group: "Settings", icon: "content" },
        { href: "/team/accounts", label: "User access", group: "Settings", icon: "access" },
        { href: "/team/emails", label: "Emails", group: "Settings", icon: "emails" },
      ]
    : [
        { href: "/team/dashboard", label: "Dashboard", group: "Program", icon: "dashboard" },
        { href: "/team", label: "Clients", group: "Program", icon: "clients" },
        { href: "/team/cohorts", label: "Cohorts", group: "Program", icon: "cohorts" },
        { href: "/team/messages", label: "Messages", group: "Program", icon: "messages" },
      ];
