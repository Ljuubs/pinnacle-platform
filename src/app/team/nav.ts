// The links along the top of every team page.

export const teamLinks = (isAdmin: boolean) => [
  { href: "/team", label: "Clients" },
  { href: "/team/cohorts", label: "Cohorts" },
  ...(isAdmin
    ? [
        { href: "/team/analytics", label: "Analytics" },
        { href: "/team/content", label: "Assessment content" },
        { href: "/team/accounts", label: "Logins and coach access" },
        { href: "/team/emails", label: "Emails" },
      ]
    : []),
];
