@AGENTS.md

# Pinnacle Assessment Platform — project notes

Read this before changing anything. It records the rules and decisions every
AI session and developer works from. Then read `docs/HANDOVER.md` for history,
current state and next steps, and update it at the end of every session.
The full plan is the "Pinnacle Assessment Platform — Phase 1 Blueprint" doc;
this file keeps the parts the code depends on. Source content (questions,
narratives, test fixtures) lives in `content/`.

## What this is
A replacement for Evolve for Pinnacle's Summit program: team dashboard, client
portal, assessment builder, automatic scoring, narrative reports, analytics.
The client record is the centre of everything, so future modules (CRM, EHR,
booking, eSignature, finance, LLM via MCP) can attach to it.

## Build rules
- Standard Next.js only. No host-specific features (Netlify Forms, Netlify
  Blobs, Vercel-only APIs). The app must move between Netlify and Vercel
  with only settings changes.
- Fake data only. No real client data until the security specialist has
  reviewed the platform and a penetration test has passed.
- Secrets never go in code or in git. They live in the host's protected
  environment variables and in `.env.local` (git-ignored) for local work.
- Access rules are enforced in the database (Supabase row-level security),
  not only by hiding things on screen.
- Small, tested steps. Each change is committed with a plain description.

## Stack
- Next.js (App Router, TypeScript, Tailwind) — this repo
- Supabase — database and logins (free plan during build)
- Netlify — hosting during build (free plan; production deploys cost credits,
  preview deploys are free, so publish to production only for demos)
- GitHub — Ljuubs/pinnacle-platform

## Decisions the code must follow
- Domain score = (average answer − 1) ÷ 4 × 100. The formula is a setting;
  every stored score records its formula version; raw answers are kept forever.
- Five score ranges: ≤20, >20–40, >40–60, >60–80, >80. Range is chosen from
  the exact score; display shows the nearest tenth (e.g. 12.5), halves round up.
- 17 domains in 4 sections (Outer Leadership, Inner Leadership, Attachment,
  Psychological Health). Names follow the pre-program report: "Creative
  Problem Solving" (not "Breakthrough Thinking"), "Well-being".
- Each domain stores which end is healthy (Neuroticism: high = watch). It
  changes no score or report; screens do not show it (Mike, 3 Dec 2026),
  except "Lower is healthier" in Analytics.
- Each question has a reverse-scored on/off setting (all off today).
- Narrative library: Appendix 3 of Pinnacle Leadership Frameworks v17.0.
- Two report templates: pre-program and post-program. Post shows both scores,
  narrative chosen by the post score only.
- Delivered reports are frozen copies; clients see a report only after a team
  member releases it. Releasing waits 30 seconds with Undo. Since 9 Dec 2026
  the PDF is kept as a file in the private Storage bucket "released-reports"
  (never changed or removed), with its SHA-256 fingerprint in the database.
- Narratives can be edited at any time, even in a published library (Mike,
  3 Dec 2026): a change to the library in use applies to every report not
  yet released; released reports never change. Each change is recorded
  with the wording it replaced. A published library keeps its shape (no
  narratives added, removed or moved).
- A cohort's pre and post surveys use the same locked question-set version.
  Starting a campaign locks its set (database rule); one pre and one post
  campaign per cohort.
- One survey, one sitting, with autosave and resume. Idle sign-out: 30
  minutes for the team, 2 hours for clients (Mike, 1 Dec 2026).
- Assignments store subject and respondent separately (ready for 360°).
- Roles: Admin (Mike, Justin, Sharon) sees everything; Coach/therapist sees
  only assigned clients (each such person is labelled Coach or Therapist,
  which is what they are, changes no access, is set by an Admin with their
  access level in User access, and is never a per-client choice; Mike,
  9 Dec 2026), with their full results, and releases (or
  withdraws) those clients' reports like an Admin (Mike, 8 Dec 2026; this
  replaced Admins opening report sections one by one); Client sees only
  their own released reports.
- Coach/therapist dashboard (Mike, 8 Dec 2026): coaches land on their own
  dashboard at sign-in; Admins open any coach's from User access. Notes on
  a client have a subject, are read by the client's coaches and every
  Admin, and are never changed or deleted. Team messages: every new
  conversation is about a client and read by its coaches and therapists
  and every Admin (Mike, 9 Dec 2026: no separate "to a team member"
  choice; private conversations started before stay readable to their
  two people). Clients see none of it.
  Notes are not split into kinds (Mike, 9 Dec 2026); note templates will
  come later to shape some notes (table note_templates is groundwork only).
- Admins and coaches must pass two-factor login (authenticator app); the
  database itself refuses them otherwise.
- A client has one email address. Only an Admin changes it, in User
  access on the client's login page, which changes the client record too;
  the client page shows it read-only and coaches change no client details
  (Mike, 9 Dec 2026). Only the client chooses their password. Clients are offered two-factor
  login but not required to use it. Only Admins create logins (public
  sign-up is off). The secret key has no table rights; all data access runs
  as the signed-in person under row-level security.
- Team management (step 10): Admins invite, change access levels, reset
  passwords and two-factor, and remove access, never for their own login.
  Removing access keeps the login and its history; nothing is deleted.
  The one exception: an Admin may delete a client profile made by mistake
  while it is empty (no answer saved, no report released), with its login.
  And once a login's access is removed, an Admin may delete that login for
  good; the client profile, answers and reports always stay (Mike, 3 Dec 2026).
- Analytics: admin-only, group averages, matched pre/post pairs only.
- Emails are a template library (Mike, 3 Dec 2026). Admins change the
  wording of the seven built-in emails (the seventh, "New message", alerts
  a team member that a message is waiting, once until they read it, and
  never contains the message; Mike, 9 Dec 2026) (the original wording in the code is
  the default and can be restored; built-ins cannot be deleted) and add
  their own, written in a formatting editor. Added emails are sent by hand:
  an Admin picks a cohort, or some of its members with a login. Wording
  uses only the platform's merge tags ("Client details" such as
  {first name}; Admins add none of their own, Mike 3 Dec 2026), never
  results, and the house terms. Files are attached in the editor as a
  link (up to 4 MB; anyone with the email can open it, so shareable
  material only). The server builds email HTML itself from
  checked content; HTML typed by anyone is never stored.
- Notification emails send from mike@pinnaclepsychedelicleaders.com for now
  and never contain sensitive results. Any address can be emailed or invited
  from the dashboard; there is no allowed list (Mike, 3 Dec 2026), so
  "fake data only" is kept by the team, and the screens say so.

## Brand
Colours: black #000 (dominant), #eef5fd light, #616b84 gray-blue,
#4f19ff violet (accent, used sparingly). Fonts: Nohemi Regular for headlines
(the weight the v5.5 report design uses; files supplied by Pinnacle;
SemiBold for the few headings the Evolve reports thicken), Geist
Regular for body and Geist Bold for small subheadings. Never recreate the
Pinnacle logo; use the supplied asset file. The report PDF replicates Mike's
Evolve report of 18 Nov 2026 exactly (it replaced the designer's v5.5
mock-up on 1 Dec 2026): measure against it before changing any size,
position or colour.

All on-screen and report text: British spelling (except "program", the
American way, Mike 9 Dec 2026); elevated, assured,
understated voice. Summit has "immersions" (never "retreats"); never
"ceremonies"; the category term is "psychedelic-enhanced leadership
development" (never "assisted"); no medical or therapeutic claims about
Pinnacle itself. Call score bands "score ranges", never "percentiles".
