# Handover: Pinnacle Assessment Platform

Status as of 3 Dec 2026 (build steps 1 to 9 merged; step 10, team management, and the design refinement pass are built on branches and waiting for Mike's review, to be merged together in one production deploy; then step 11). Read `CLAUDE.md` first (rules and decisions), then this
file (history, current state, next steps). Update the "Current state" and "Next
steps" sections at the end of every working session.

## Background

Pinnacle (psychedelic-enhanced leadership development for executives and
founders) used Evolve (evolveassess.com) to run Summit pre- and post-program
assessments. Pinnacle is replacing it with its own platform. Mike Ljubsa
(co-founder) is leading a vibe-coded phase 1 to see how far it can go; a
high-calibre AI specialist will review it later and may continue or rebuild it.
The long-term goal is end-to-end company software (CRM, EHR, booking,
eSignature, QuickBooks, LLM access via MCP), so the client record is the centre
of the data model.

The full plan is the "Pinnacle Assessment Platform — Phase 1 Blueprint" doc
(claude.ai artifact: https://claude.ai/artifact/HXt7XKCaRaBor9dBbxQ6TJ).

## How Mike works (important)

- No coding background. Explain at a high-school level, teach as we go, use
  plain analogies, define every technical term the first time.
- Lead with the answer. Make clear recommendations; name trade-offs plainly.
- Never present unverified information as fact. Check live documentation for
  anything about pricing, tool behaviour or current UI before stating it.
- Never give click-by-click UI directions from memory. Ask for a screenshot and
  guide from what is actually on screen.
- No more than two next steps at a time.
- Ask before any strategic decision that is genuinely Pinnacle's to make;
  disclose and ask before any substitution or compromise.
- Flag limitations before starting work, not after.
- Mike handles all secrets (passwords, keys, tokens). They never pass through chat.

## People

- Mike Ljubsa (mike@pinnaclepsychedelicleaders.com): co-founder, Admin, project lead
- Justin Townsend: co-founder (CEO), Admin
- Sharon Toye: co-founder, Admin; author of the leadership framework and the
  report narratives (Pinnacle Leadership Frameworks v17.0)
- Coaches and therapists: second access level
- Clients: Summit participants (executives)

## Accounts and services (all set up 27 Nov 2026)

| Service | Detail |
| --- | --- |
| GitHub | Account `Ljuubs`, private repo `Ljuubs/pinnacle-platform`, Claude GitHub App installed on this repo only |
| Netlify | Free plan, linked to the repo, live at https://pinnacle-assessment-hub.netlify.app (publicly visible holding page, noindex) |
| Supabase | Free plan, project `pinnacle-platform`, ID `uxmjmifzcvodrhvpnhvr`, region us-west-2 (Oregon; Mike chose to keep it). GitHub integration linked to the repo, working directory `.` |

Costs verified 27 Nov 2026: build phase $0/month. Real-data phase about
$45/month (Supabase Pro $25 for backups + Netlify or Vercel Pro $20). Pinnacle
will not operate under HIPAA. A lawyer must still confirm which privacy laws
apply (Canada, Jamaica, EU) before real data, which may require moving the
Supabase project to another region (recreate project, rerun migrations).

## Key findings from the Evolve analysis

- Evolve's scoring was simply sum ÷ maximum (= average answer × 20). Verified
  against all 17 domains of Mike's report (see `content/fixtures/`).
- That formula makes the 0–20% range reachable only if every answer is 1, so
  the most serious narratives were almost never shown. Pinnacle approved the
  rescaled formula: (average − 1) ÷ 4 × 100.
- Evolve's post-program example showed the Neuroticism narrative for the pre
  score instead of the post score. Our build must test that every narrative
  matches its score range.
- The four Anxiety & Stress items are positively worded ("I am free of..."),
  which Mike himself misread. Flagged to the team for the question rewrite.
- Sharon's doc calls the ranges "percentile bands"; they are score ranges, not
  percentiles. Agreed to call them score ranges.
- Appendix 2 of the Frameworks doc (dimension interrelation matrix) is a
  coaching aid; Pinnacle decided to leave it out of the platform.

## Content in this repo

- `content/questions-current.json`: the 70 current questions (being rewritten).
  Open item: the Inner Leadership items are sentence endings ("is always full
  of new ideas?"); the opening stem shown to clients must be confirmed.
- `content/narratives-v17.json`: 17 domains × 5 score ranges = 85 narratives
  from Appendix 3 of Pinnacle Leadership Frameworks v17.0 (final content).
- `content/fixtures/mike-evolve-pre-2026-11-18.json`: Mike's answers and
  Evolve's scores, used as a test case.
- `content/report-template-pre-v1.json`: the pre-program report's fixed text
  (introduction, How to Read, section introductions, domain descriptions,
  the two-ended labels for the Inner Leadership traits, and "Bringing It All
  Together"), taken from the Jan 2026 pre-program report docx and lightly
  edited for British spelling and current domain names. Sharon to review.
  The post-program text is still only in the Evolve example PDF.

## Build order (from the blueprint)

1. Set-up — accounts, empty app online, fake client set
2. The spine — content loaded, survey taken, scored, plain report
3. Logins and access rules
4. The real report — brand, four chart types, pre template, PDF
5. Campaigns and client hub, autosave and resume
6. Release and notifications
7. Post-program report
8. Builders (questions, domains, scoring, narratives)
9. Aggregate analytics
10. Team management
11. Handover pack for the specialist

## Current state

- Step 1 nearly done: starter app live on Netlify; Supabase project created and
  linked to GitHub.
- Supabase applies database changes automatically: pull request #3 added a
  test migration, and after it merged to `main` the `deploy_check` table
  appeared in the Table Editor (checked 30 Nov 2026). The content migration
  below removes that table.
- Step 2, part 1 done (30 Nov 2026, pull request #1, merged to `main`): the scoring engine in `src/lib/scoring/`. Pure functions, no database.
  - `formulas.ts`: `rescaled-v1` (current, approved) and `evolve-legacy` (for
    comparison). Scores are held as whole-number fractions so decimal rounding
    error can never move a score across a range limit.
  - `ranges.ts`: the five score ranges, chosen from the exact score; display
    shows the nearest tenth, halves rounding up (Mike's decision, 30 Nov 2026:
    6.25 shows as 6.3, 12.5 stays 12.5).
  - `narratives.ts`: picks the narrative for a domain and range; a missing or
    blank narrative is an error, never a blank report.
  - `score.ts`: validates answers (complete, each once, whole numbers 1–5),
    applies reverse scoring, returns per-domain results recording the formula
    version.
  - Tests: `npm test` (Node's built-in test runner; no test library needed).
    25 tests, including all 17 of Evolve's scores reproduced from Mike's answers
    and a sweep of every possible total in every domain checking the narrative
    matches the range.
- Step 2, part 2 (30 Nov 2026, pull request #4): content tables and content.
  - `supabase/migrations/20261130040000_content_tables.sql`: tables
    `sections`, `domains`, `question_sets`, `questions`,
    `narrative_libraries`, `narratives`. Database rules: five score ranges
    only, no blank narratives or questions, one narrative per domain and range.
    A locked question set (`locked_at` set) can never be changed, added to,
    deleted or unlocked (enforced by database triggers). Row-level security
    is on for every table with no policies yet, so nothing is readable
    through the public connection until step 3 adds role rules.
  - `supabase/migrations/20261130040100_load_content_v1.sql`: GENERATED by
    `npm run content:migration` (code in `src/lib/content/`) from the two
    files in `content/`. Question set "Summit assessment" version 1 (not
    locked); narrative library "Pinnacle Leadership Frameworks" 17.0.
  - Tests: `npm test` checks the migration still matches the content files
    and that bad content (blank narrative, wrong count, unknown domain) is
    rejected. Set `PINNACLE_TEST_DATABASE_URL` to an empty throwaway Postgres
    database to also apply every migration for real and check counts, that
    each stored narrative is the one the scoring engine picks, row-level
    security, and the locking rules. 43 tests pass (Postgres 16, 30 Nov 2026).
  - Changing content later: edit the file in `content/`, then add a NEW
    migration (never edit one already merged; Supabase only runs each file once).
    The question rewrite will become question set version 2.
- Technical note: `npm install vitest` fails with an npm bug ("edgesOut"), so
  tests use Node's built-in runner. `tsconfig.json` now allows `.ts` import
  paths for this. `@types/node` moved to v22 to match Node 22.

- Step 2, part 3 (30 Nov 2026, pull request "plain survey and report pages"):
  fake clients take the survey, it is scored and saved, and a plain report
  appears. Decision (Mike, 30 Nov 2026): before logins, the app reads the
  database with a private server-only Supabase secret key, so the narratives
  are never publicly readable.
  - `supabase/migrations/20261201010000_clients_and_assessments.sql`: tables
    `clients` (the centre of every record; `is_fake` must be true, so the
    database refuses real clients until that rule is deliberately removed),
    `assignments` (subject and respondent stored separately, for 360° later;
    kind pre/post; question set), `answers` (raw, kept forever) and
    `domain_scores` (one per domain per formula version, with the raw sum so
    the exact score is never lost). Seeds three fake clients, each with one
    pre-program assessment. Database rules: answers only to questions in the
    assessment's own question set; nothing changes once submitted; scores and
    submitted assessments can never be changed or deleted.
  - Submitting is one database step, `submit_assessment`: answers, scores and
    "complete" are saved together or not at all, and the database checks the
    scores' counts and sums against the answers. It is the only way to write
    answers and scores.
  - Table rights: the public roles (`anon`, `authenticated`) have no rights on
    any table, on top of row-level security; logins (step 3) grant back what
    each role needs. The server role (`service_role`, which the secret key
    uses) can read content, read and start assessments, and submit; it can
    delete nothing and cannot edit content.
  - Server code in `src/lib/server/` (`import "server-only"`, so the build
    fails if browser code ever imports it): `supabase.ts` (the connection),
    `assessments.ts` (all reads and writes; every function checks demo access
    first), `demo-access.ts` (the preview password).
  - Pure logic in `src/lib/assessments/build.ts`: turns database rows into the
    scoring engine's shapes, builds the submission, and builds the report.
    Each time a report is shown, the scores are worked out again from the raw
    answers and the report is refused if any stored score disagrees.
  - Pages under `/demo` (plain, unbranded): `/demo/sign-in`, `/demo` (fake
    clients and their assessments; start a new one), `/demo/survey/[id]` (all
    70 statements on one page, 1 to 5), `/demo/report/[id]` (17 domains by
    section with score, score range and narrative; appendix of answers).
  - Preview password: `/demo` needs the `DEMO_PASSWORD` setting (16+
    characters). Without it the preview is closed. A one-way fingerprint of
    the password is kept in a cookie for 12 hours. Added because the site
    address is public and anyone could otherwise read the narratives by taking
    the survey. Replaced by real logins in step 3.
  - Tests: 73 with a test database (53 without). `npm test` now runs test
    files one at a time (`--test-concurrency=1`) because the database test
    files share one throwaway database. Database test helpers are in
    `src/lib/testing/database.ts`; they create Supabase's three roles in a
    plain Postgres so the table-rights tests mean the same thing there.
  - Checked end to end against the real Supabase on 30 Nov 2026 (on the
    free Deploy Preview of PR #6): fake client Avery Fairbrook's survey was
    submitted with a known answer pattern, and all 17 scores, score ranges
    and narratives on the report matched the scoring engine run separately.
  - Two setting slips on the way, both fixed (PR #6 and in Netlify):
    the key's name was first pasted instead of the key (Netlify's secret
    scan then stopped the publish, because that name also appears in the
    Next.js runtime's files); then Supabase refused the pasted key
    ("Invalid API key") although its last four characters matched. PR #6
    takes any spaces or line breaks out of the key, checks its shape, and on
    a refusal logs only its length and first 15 characters. With that, the
    same key worked, so a hidden space or line break in the paste is the
    likely cause.

- Step 3 (30 Nov 2026, pull request "logins and access rules"): logins, the
  three access levels, and two-factor login, enforced in the database.
  - `supabase/migrations/20261202010000_logins_and_access.sql`:
    `app_users` (each login's access level: admin, coach or client; a client
    login belongs to one client record), `account_invites` (an Admin prepares
    a login; when the login is created in Supabase Auth with that email, a
    trigger turns the invite into an `app_users` row), `coach_clients` and
    `coach_sections` (which clients a coach has, and which of the four report
    sections are open to them per client; none by default; removing the
    client closes the sections). Mike's own invite (Admin) is seeded.
  - Rules (row-level security): Admins see everything; coaches see assigned
    clients and their assessments, and scores, answers and narratives only
    for opened sections; clients see their own record, their assessments and
    the questions, but no scores or narratives (reports reach clients only
    once released, step 6). Admins and coaches get nothing at all unless the
    session has passed two-factor login (`aal2`); a client who has switched
    two-factor on must use it too. A login with no access level sees nothing.
  - `submit_assessment` now runs as the client: only the client who answers
    the assessment can submit it (not even an Admin), and the database now
    also checks each score's display value and score range from its raw sum
    (rescaled-v1 only), so a hand-crafted request cannot store a wrong range.
  - The secret key (`service_role`) now has no rights on any table; the app
    uses it only to create logins (`src/lib/server/accounts.ts`, after
    checking the caller is an Admin). Every other read and write runs as the
    signed-in person (`userDatabase()` in `src/lib/server/supabase.ts`).
  - App: `/sign-in` (email and password, sent from the browser straight to
    Supabase so its per-address limits on repeated attempts apply),
    `/two-factor` (set up an authenticator app with a QR code, or enter the
    code), `/team` (clients), `/team/report/[id]` (plain report, only the
    sections the viewer may see), `/team/accounts` (Admins: create logins
    with a password the Admin chooses, assign clients to coaches, tick open
    sections), `/portal` (client: their assessments) and
    `/portal/survey/[id]`. `src/proxy.ts` keeps logins fresh and signs out
    idle sessions: 30 minutes for two-factor sessions (the team), 2 hours
    otherwise (clients, until autosave in step 5). The `/demo` pages and
    the `DEMO_PASSWORD` setting are gone.
  - Tests: 100 pass with a test database (`access.test.ts` signs in as each
    role and checks what the database returns). The test helpers add a small
    stand-in for Supabase's auth schema.
  - Checked end to end on 30 Nov 2026 against a full local copy of Supabase
    (Supabase CLI in Docker, all migrations applied by Supabase itself):
    Admin two-factor set-up, creating coach and client logins, assigning a
    client and opening one section, a client taking the survey, the coach
    seeing only that client and only that section, "not found" for other
    clients, the full report for the Admin, and idle sign-out (24 of 24
    checks). The live project still needs the settings below.

- Step 4 (the real report) built on branch `claude/project-thread-jt80tz`,
  30 Nov 2026, following the designer's "Pinnacle Report v5.5" mock-up
  (Mike chose to follow it closely, then asked for an exact replica):
  - `src/lib/report/pdf.tsx` builds the A4 PDF on the server
    (@react-pdf/renderer), served by `/team/report/[id]/pdf` (team only,
    same section rules as the page, never cached). The report page shows
    that same PDF in the page (`?inline=1`), so screen and download always
    match; the old on-screen version was removed.
  - Every size, weight, colour and position was measured from the v5.5 PDF
    (pdfplumber) and the rendered PDF was measured the same way: text
    positions match to the point. Where the designer's spacing varies
    between blocks, the average is used. To check a change, render the
    report, measure both PDFs and compare page by page.
  - Two-column text (introduction, summary) is split with real font
    measurements in `src/lib/report/columns.ts`.
  - Four chart types, with shared geometry in `src/lib/report/charts.ts`:
    radar (Outer Leadership, Psychological Health), position bars, two-ended
    bars (Inner Leadership) and a ring (Attachment).
  - Fonts as in v5.5: Nohemi Regular (headlines), Geist Regular (body) and
    Geist Bold (domain names on opening pages), from the files Mike
    supplied; logo PNGs in `public/brand/` are Mike's files, cropped and
    resized only.
  - The design's photos are in `public/report/` (cover, introduction,
    Attachment, Psychological Health line art, summary). Mike's rule: if a
    photo is part of something he supplies, its licence is in place.
  - Domain orders, "(reversed score)" headings and "(reverse scored)" radar
    labels follow v5.5 (orders and the reversed flag live in
    `content/report-template-pre-v1.json`).
  - Left out on purpose: Psychological Health part 2 (clinical screenings
    that are not collected) and the second "Submission 2" series (that is
    the post-program report, step 7). The legend says "Submission 1", as in
    the design.
  - Checked end to end against a local Supabase: client submits, Admin page
    and PDF (18 pages), coach PDF holds only Attachment, signed-out and
    client requests refused (15 of 15 checks). 77 unit tests pass.
  - Merged to `main` 30 Nov 2026 (pull request #9). On the live site the
    PDF then failed (500 error, so the report box showed a Firefox error):
    the build had copied fontkit's Unicode data file into its own bundle,
    and Netlify did not ship that copy. Fix: `next.config.ts` lists
    `@react-pdf/renderer` and `fontkit` in `serverExternalPackages`, so they
    load from `node_modules` with their own data files. The live site's
    server errors can be read in Netlify under Logs, Functions,
    `___netlify-server-handler` (Mike's built-in browser is signed in).

- Appendix and "How to Read This Report" (30 Nov 2026, branch
  `claude/project-thread-pqpbz4`, builds on the PDF fix in PR #10). Mike
  supplied his real Evolve report of 18 Nov 2026 ("Pinnacle Report - Mike
  Ljubsa 19-11-2026", 17 pages); it is a newer design than v5.5 and is now
  the reference for these two parts:
  - "How to Read This Report" is its own page after the introduction (black,
    one full-width column, dandelion photo `public/report/how-to-read.jpg`
    taken from that PDF with its text removed). Wording copied from it
    (template version 2), with the typo "opporutnity" corrected.
  - The appendix is one table per section (question, domain, answer) with
    the violet "pre-program" legend and the 1 to 5 scale, in Geist Medium
    7.44 pt (`src/lib/report/assets/Geist-Medium.ttf`). Layout in
    `src/lib/report/appendix.ts`; a section that does not fit starts a new
    page, and Outer Leadership's 30 rows are drawn closer together, both as
    in the original. Attachment's domain column is empty, as there.
  - Page numbers at the foot of every inside page, as in that report.
  - That report's text is set without kerning; these pages do the same so
    every line breaks where the original's does.
  - Checked against Mike's PDF with his own answers: every line of both
    parts in the same place within 1 pt (text measured with pdfplumber, pages
    overlaid as images). 80 tests pass; build passes.
  - Differences kept on purpose: our domain name "Well-being" (the original
    says "Mental Health & Wellbeing"), per the locked naming decision.

- Whole report matched to the 18 Nov 2026 report (1 Dec 2026, same branch
  and pull request #11). Mike chose "match every page", so that report
  replaces v5.5 as the reference for every page. The reference PDF is in the
  project files (uploads, `e7d0d5b9-...`); it is not in the repo.
  - Cover "Summit Pre-Program Profile"; introduction and summary as single
    black reading pages like How to Read (no side logo); violet charts and
    markers: dot (Outer), bar (Inner), ring (Psychological Health), pill
    (Attachment); "pre-program" legends; Attachment's "Understanding your
    score" heading; Psychological Health narratives in Geist Medium; footer
    on the back cover.
  - Domain orders, intros, descriptions and pole texts follow that report
    (template version 3, with the edits listed in its `sources`). The
    "(reversed score)" labels are gone, as in that report; the reversed flag
    is still stored.
  - Page backgrounds (cover, Attachment, Psychological Health, summary) are
    that PDF's own images with its logos painted out; the supplied logo
    files are drawn on top. The radar spokes and label positions are copied
    from it; the Psychological Health radar is stretched sideways there, and
    ours is too.
  - Line breaks: the original was made by a web browser, whose text widths
    differ slightly from the font's. `pdf.tsx` breaks every body line itself
    (`WRAP` widths, fitted against every line of the original) and, like a
    browser, also after hyphens and dashes. Fixed text now breaks as the
    original does except three lines (a dash measuring differently).
  - Checked with Mike's answers: every text line's position within 0.2 pt of
    the original on every page, charts overlaid as images. Scores differ
    from Evolve's on purpose (our formula; one decimal place), so markers
    sit in different places, and our narrative library is longer in places,
    so Inner Leadership runs to three pages (the original fits two) and the
    PDF has 18 pages, not 17. 82 tests pass; build passes.

- Step 5 (1 Dec 2026, branch `claude/project-thread-qnymu5`): cohorts,
  campaigns, the client hub, progress tracking, autosave and resume.
  - `supabase/migrations/20261203010000_campaigns_and_autosave.sql`:
    `cohorts` (named, dated Summit groups), `cohort_members` (a client can
    belong to more than one), `campaigns` (one pre- and one post-program per
    cohort, with an optional due date) and `assignments.campaign_id`.
    Database rules: starting a campaign locks its question set for good; a
    cohort's post-program campaign must use the pre-program one's question
    set; an assessment from a campaign must match its kind and question set
    and go only to a cohort member, once; a campaign keeps its cohort, kind
    and question set (only the due date changes) and is never deleted.
    `send_campaign` sends to every member who has not had it (Admins only).
    `save_answers` is autosave: only the client who answers it, only while
    open. `assessment_progress()` gives answered / total / last saved for
    each assessment the caller may see: counts only, so a coach sees
    progress without seeing answers. Seeds the fake cohort "Summit January
    2027 (fake)" with the three fake clients and no campaign (starting one
    locks question set version 1, so it is done from the app on purpose).
  - Who sees what: Admins everything; coaches the cohorts and campaigns of
    their assigned clients, only those clients' memberships and progress;
    clients the campaigns they received (for the due date) and their own
    answers while the assessment is open, not cohorts or other members.
  - Server code `src/lib/server/campaigns.ts`; status wording and dates in
    `src/lib/campaigns/status.ts` (pure, tested).
  - Pages: `/team` (clients with cohort and latest status; Admins add a
    client), `/team/clients/[id]` (the client hub: assessments with status,
    due and last saved dates and report link, cohorts, and for Admins the
    login, two-factor state and coaches with their open sections),
    `/team/cohorts` (cohorts with each campaign's tally; Admins add a
    cohort), `/team/cohorts/[id]` (per campaign: tally, each client's status,
    "past due date", report links; Admins start the pre- then post-program
    campaign, send to clients added later, change the due date, add and
    remove members). The ad-hoc "Start a new pre-program assessment" button
    is gone: assessments are sent through campaigns. The three assessments
    seeded in step 2 show as "sent before campaigns".
  - Portal: each assessment shows how many statements are answered and the
    due date; "Begin" becomes "Continue". The survey saves each answer about
    half a second after it is chosen (quick changes go together), shows
    "All answers saved" (or "Not saved yet: trying again" and retries every
    5 seconds), warns before leaving with an unsaved answer, and on return
    ticks the saved answers and opens at the first unanswered statement.
    Submitting still sends every answer, so it never depends on the last
    autosave.
  - Idle sign-out: Mike chose (1 Dec 2026) to keep 2 hours for clients.
  - Tests: 136 with a test database (`campaigns.test.ts`: 12 database tests
    of the rules above; `status.test.ts`: 5). Build and lint pass.
  - Checked end to end on 1 Dec 2026 against a full local Supabase (all six
    migrations applied by Supabase itself), in a real browser: Admin starts
    the pre-program campaign (sent to 3, set locked); a client answers 10,
    leaves, returns to "Continue", sees the 10 ticked and lands on statement
    11, changes an earlier answer, finishes and submits (the changed answer
    is the one saved); a second client stops at 3; the cohort page shows
    1 of 3 submitted, 1 in progress, 1 not started and "past due date"; the
    hub shows login, cohort, coach and report; the report PDF still builds;
    the post-program form uses the same set; the coach sees only their
    client and no controls, and "not found" for another client; signed-out
    visitors are sent to sign in (21 of 21 checks).

- Step 6 (1 Dec 2026, PR #13): report release
  and notification emails.
  - `supabase/migrations/20261204010000_release_and_notifications.sql`:
    `report_releases` (a frozen copy of a released report: the exact PDF,
    its SHA-256 fingerprint, and the report data it was drawn from, with
    formula, library and template versions) and `email_outbox` (every
    notification email, recorded before it is sent; it holds names, the kind
    of assessment and the due date, never results).
  - Release rules: only an Admin releases, only a submitted, complete
    report, and `release_report` checks every score and score range in the
    report data against the stored scores. A released copy is never changed
    or deleted; an Admin can withdraw it (the client loses access, the copy
    is kept) and release again as a new copy. The client sees only their own
    current releases; the client's coaches see that it was released, never
    the copy (it holds every section). The PDF is read only through
    `released_report_pdf` (column rights keep the `pdf` and `snapshot`
    columns unreadable directly).
  - Who receives what (approved by Mike 1 Dec 2026): invitation to the client when a campaign sends
    them an assessment; reminder to the client when an Admin or their coach
    presses "Send reminder" (at most once in 24 hours); "submitted" to every
    Admin and the client's coaches; "report ready" to the client on release.
    A client with no login gets no email. Triggers queue them in the
    database.
  - Delivery (`src/lib/server/email.ts`): straight after each action, as the
    signed-in person, through `claim_emails` / `finish_email`. A person may
    deliver only the emails their own action caused; an Admin may deliver
    any (the "Send waiting emails now" button). So the secret key still has
    no table rights. Failures are retried up to 5 times; emails unsent after
    a day expire instead of going out late. Resend's API (plain `fetch`, no
    package), with an idempotency key per email.
  - Without `RESEND_API_KEY` nothing is sent (the emails are only
    recorded). With it, email goes to any address. (Until 3 Dec 2026 an
    allowed list, `EMAIL_ALLOWED_RECIPIENTS`, held everything else; Mike
    asked for it to go, so the team can invite anyone from the dashboard.
    Old "held" rows stay in the outbox as history.)
  - Wording: `src/lib/email/templates.ts` (draft, for Mike's approval;
    tests refuse scores, numbers other than the due date, and the forbidden
    words).
  - Pages: report page shows release status, "Release to client" and
    "Withdraw from the client" (Admins); cohort page and client hub show
    "Send reminder" (Admins and the client's coach) with the last reminder
    date, and the release date; `/team/emails` (Admins): sending status,
    every recorded email and what happened, and the wording of all four
    emails; portal: "Read your report" and "Download it as a PDF" once
    released; `/released/[id]` serves the frozen PDF.
  - Tests: 154 with a test database (`release.test.ts`: 10 database tests;
    `email.test.ts`: 8). Build and lint pass.
  - Checked end to end on 1 Dec 2026 against a full local Supabase (all
    seven migrations applied by Supabase itself), in a real browser, with a
    stand-in for Resend (`RESEND_API_URL`, for tests only): campaign
    invitations (allowed address sent, other held, no-login client none);
    coach reminder and the 24-hour refusal; submit emails to Admin and
    coach; no report before release; release, the "report ready" email, the
    client's PDF identical to the stored copy; another client, the coach
    and signed-out visitors refused; withdrawal removes the client's access
    and keeps the copy; no email mentions results (28 of 28 checks).
  - Not built: automatic reminders (need a timed job), password-reset
    emails (step 10; Supabase Auth would send them through the same Resend
    account by SMTP), the post-program report's release (step 7).

## Settings (environment variables)

Names are in `.env.example`. Values never go in git or chat; Mike enters them
in Netlify (site configuration, environment variables), for all deploy
contexts, and a new deploy is needed before changes take effect.

| Name | Value | Secret? |
| --- | --- | --- |
| `SUPABASE_URL` | `https://uxmjmifzcvodrhvpnhvr.supabase.co` | No |
| `SUPABASE_PUBLISHABLE_KEY` | The project's publishable key (starts `sb_publishable_`), from Supabase under Settings, API Keys | No (the database rules protect everything it can reach) |
| `SUPABASE_SECRET_KEY` | A Supabase secret key (starts `sb_secret_`), today `netlify_server_2`. Used only to create logins | Yes: mark as secret |

Email settings (step 6), also in Netlify for all deploy contexts:

| Name | Value | Secret? |
| --- | --- | --- |
| `RESEND_API_KEY` | A Resend API key (starts `re_`), sending access only | Yes: mark as secret |
| `EMAIL_FROM` | `Pinnacle <mike@pinnaclepsychedelicleaders.com>` (the default if unset) | No |
| `SITE_URL` | `https://pinnacle-assessment-hub.netlify.app` (the default if unset) | No |

Email domain: pinnaclepsychedelicleaders.com's DNS is at Namecheap and its
mail is Google Workspace. Resend set up with Mike, 1 Dec 2026: Resend free
plan, domain pinnaclepsychedelicleaders.com verified (records at Namecheap:
TXT `resend._domainkey`, CNAME `rsend`, CNAME `send`; they do not touch the
Google mail records; Resend's "receiving" stays OFF, since it would change
where mail arrives). In Netlify: `RESEND_API_KEY`
(secret; Production, Deploy Previews, Branch deploys). `EMAIL_FROM` and
`SITE_URL` are left unset, so the defaults above apply.
`EMAIL_ALLOWED_RECIPIENTS` is no longer read (3 Dec 2026) and can be
deleted from Netlify. A verified domain lets Resend send to any recipient;
the free plan allows 100 emails a day (UTC day) and 3,000 a month, counted
per recipient (checked against Resend's "Account quotas and limits" page,
3 Dec 2026). Past the quota Resend refuses the email and it shows as
"Failed" on the Emails page.

`DEMO_PASSWORD` is no longer used and can be deleted from Netlify.

Supabase settings this step relies on (Authentication section of the
dashboard): TOTP (App Authenticator) multi-factor enabled (checked: on, 30
Nov 2026); "Allow new users to sign up" switched OFF, so only Admins create
logins (switched off by Mike and checked, 30 Nov 2026).
- Step 7 (1 Dec 2026, branch `claude/project-thread-2n5cj0`): the
  post-program report. Reference: Mike's Evolve post-program report
  "Pinnacle Report - Post Program - Final-1.pdf" (16 pages, a real client,
  19 May 2026; uploaded to the project, not in the repo). Mike: everything
  as in that example, with our own narratives in the score sections.
  - Pairing (`pairReports` in `src/lib/assessments/build.ts`;
    `getReport` in `src/lib/server/assessments.ts`): a post-program
    assessment is paired with the same client's submitted pre-program
    assessment from the same cohort's pre campaign. Both are rebuilt from
    raw answers and checked; reports using different formulas, domains,
    questions or question sets are refused. No pre-program assessment (or
    a coach who can no longer see the cohort): the report shows the
    post-program scores alone, and the team page says so.
  - Narratives follow the post-program score only and start
    "Post-program score: ". Pre-program scores are drawn in black beside
    the violet post-program ones: bar markers and labels, the black radar
    polygons, a black inner arc and figure on the Attachment ring, a
    pre-program column in the appendix, and two-entry legends. Every size
    and position was measured from the example with pdfplumber (constants
    `PAIR_LEGEND`, `PRE_BAR`, `RING_PAIR`, `PSYCH_RADAR_PAIR_SHIFT`,
    `APPENDIX.colPre` in `src/lib/report/`).
  - Template: `content/report-template-post-v1.json` (introduction and
    "How to Read" share one page, as in the example; summary questions as
    in the example, "organisation" in British spelling). Section and
    domain texts are the pre-program ones.
  - Differences from the example, on purpose: our domain names ("Creative
    Problem Solving", "Well-being"); our narratives are longer, so the
    report runs to 17 pages (Neuroticism moves to its own page) instead
    of 16.
  - Fixed for both reports: the Inner Leadership legend on its second page
    had lost its markers.
  - Release, the team page and the PDF download now accept post-program
    reports (`templateFor(kind)`). No database change in this step.
  - Tests: 109 without a database (new: post template, 200 random answer
    pairs checking narratives follow the post score, both scores on bars,
    radars and appendix, the post-only fallback, appendix layout with the
    pre column). Build and lint pass. Not checked end to end on a local
    Supabase; there is no migration, so the Deploy Preview works against
    the live database.
  - Samples (fake client): `/mnt/project-files/step7/` in the project.

- Step 8 (1 Dec 2026, branch `claude/project-thread-138de5`, built on top
  of step 7): the builders. Admins edit the assessment content from the
  dashboard (`/team/content`, "Assessment content" in the team menu).
  - `supabase/migrations/20261205010000_content_builders.sql`:
    - Question sets: a question set now locks the first time anyone is sent
      it (any assessment, not only a campaign), and the migration locks
      sets already sent, so on the live site version 1 locks (it was sent
      to the step 2 fake assessments). A set can only lock when every
      domain has a question. `create_question_set_draft` copies a set to
      the next version number; `add_question` (new code, one higher than
      any code used by any version, so a code always means one question),
      `remove_question`, `move_question` (within its report section) and
      `delete_question_set_draft`; Admins may update wording, domain and
      reverse scoring directly, on drafts only. Positions are unique but
      checked at the end of each step (deferred), so moves work.
    - Narrative libraries: `published_at` (17.0 is published), and
      `content_settings`, one row naming the library reports use (always a
      published one). `create_narrative_library_draft` copies a library with
      a new version label; Admins edit draft narratives;
      `publish_narrative_library` (needs all 85) locks it for good and puts
      it into use; `use_narrative_library` switches back to any published
      one; `delete_narrative_library_draft`. Published libraries and their
      narratives can never change.
    - Domains: Admins may rename (40 characters at most, unique). Sections,
      the number of domains and which end is healthy stay fixed, because the
      report layout is built around them.
    - Drafts are visible to Admins only; coaches and clients see locked sets
      and published libraries. Every change needs an Admin with two-factor.
  - Reports now take narratives from the library in use
    (`libraryInUse` in `src/lib/server/assessments.ts`) instead of the fixed
    17.0. Released reports are frozen copies, so only reports not yet
    released change when a new library is published.
  - Scoring settings (`/team/content/scoring`) are shown, not editable: Mike
    chose (1 Dec 2026) no formula switch until Pinnacle wants one. The page
    reads the formula, ranges and scale from the scoring engine itself.
  - Code: `src/lib/server/builders.ts` (server, Admin only),
    `src/lib/content/builder.ts` (pure checks and labels), pages under
    `src/app/team/content/`. The cohort page labels a draft set "draft:
    starting the campaign locks it", and refuses an incomplete one with a
    plain message.
  - Not built (left for later): editing the report templates' fixed text
    (introductions, domain descriptions), answer-scale labels, and the
    Inner Leadership question stem. All three are still in files in
    `content/`.
  - Tests: 186 with a test database (`builders.test.ts`: 12 database tests;
    `builder.test.ts`: 6). Build and lint pass.
  - Checked end to end on 1 Dec 2026 against a full local Supabase (all
    eight migrations applied by Supabase itself), in a real browser: a
    client submits a survey; the Admin makes version 2, edits wording and
    reverse scoring, moves, adds and removes a question (version 1
    untouched); renames a domain (the report PDF shows the new name; a
    duplicate is refused); sees the scoring settings with no switch; makes
    library 17.1, edits a narrative (not in the report until published),
    publishes it (the report PDF shows the new text), switches back to 17.0
    (the old text returns); starts a campaign on version 2, which locks it;
    a coach and a client are kept out of the builders (35 of 35 checks).

- Font weights (2 Dec 2026): Mike sent the whole Nohemi family. The
  Evolve reports draw two kinds of heading in Nohemi Regular with a thin
  outline (0.0345 em, a "fake bold"): the domain names on the Outer
  Leadership and Psychological Health opening pages, and "Understanding
  your score". Those now use Nohemi SemiBold, the real weight closest to it
  (compared by stem width and ink at 600 dpi), with letter spacing set so
  they are as wide as the original's. Every other Nohemi text in both
  reports is Regular (checked glyph by glyph), so nothing else changed.

- Step 9 (2 Dec 2026, branch `claude/project-thread-svkccz`): aggregate
  analytics. Admins only (`/team/analytics`, "Analytics" in the team menu).
  - Views: all cohorts together, one cohort, or a comparison of any two
    groups the Admin picks from two lists ("All cohorts" or any cohort; Mike
    asked for this on 2 Dec 2026). The comparison opens on All cohorts
    against the newest cohort with results; a cohort with no matched pairs
    shows an empty column with a note. For each of the 17 domains: the group's pre- and post-program
    average, the change, a small pre/post line (open circle = pre, violet dot
    = post), and how many clients' score range moved up, stayed the same or
    moved down. Neuroticism is labelled "Lower is healthier".
    Changes show a % sign ("+30.0%"; Mike, 2 Dec 2026): scores run from
    0 to 100, so they are percentage points, not a relative change.
  - Only matched pairs count: a client is included only if they submitted
    both the pre- and post-program assessment of the same cohort's
    campaigns (self-assessments only, so 360° feedback added later never
    mixes in). Assessments sent before campaigns are left out. The page says
    how many were left out (pre only, post only). On "All cohorts", a client
    in two cohorts counts once for each.
  - Group averages only; no client name appears. Under 5 clients the page
    notes that averages sit close to individual results (nothing is hidden;
    Admins can see every report anyway).
  - Built on stored raw data: each score is worked out again from the stored
    total of the answers and the number of questions (`raw_sum`,
    `question_count`) with the current formula, so a formula change carries
    through by itself. Averages are exact fractions; shown to one decimal
    place, halves up; a change rounds halves away from zero, so a rise and a
    fall of the same size show the same figure.
  - Code: `src/lib/analytics/aggregate.ts` (pure: pairing, averages, range
    moves; tests in `aggregate.test.ts`), `src/lib/server/analytics.ts`
    (Admin only, reads as the signed-in Admin, a page at a time past
    Supabase's 1,000-row limit), `src/app/team/analytics/page.tsx`.
  - No database change: Admins can already read every score under the
    existing access rules, and coaches and clients are turned away from the
    page (the database would in any case give a coach only their own
    clients' opened sections).
  - Tests: 128 without a database (13 new). Build and lint pass.
  - Checked end to end on 2 Dec 2026 against a full local Supabase (all
    eight migrations), in a real browser, with 19 fake surveys across three
    cohorts (one with only a pre-program campaign, dropouts, and assessments
    sent before campaigns): every figure in every view matched a separate
    calculation in Python; no client name on the page; the coach, a client
    and a signed-out visitor were turned away (15 of 15 checks; 23 of 23
    after the comparison lists were added).
    Screenshots: `/mnt/project-files/step9/` in the project.

- Step 10 (3 Dec 2026, branch `claude/project-thread-g9xdqv`): team
  management.
  - `supabase/migrations/20261206010000_team_management.sql`:
    `removed_access` (a removed login's access level, set aside so it can
    be given back) and `login_emails` (a record of every invitation and
    password-reset email: who, when, what happened; never the link).
    Admin functions, each checked in the database (Admin with two-factor
    passed; never your own login, so an Admin always remains):
    `team_logins()` (every login with its state: invited, active, removed;
    two-factor on or off; last sign-in), `set_access_level` (Admin and
    Coach / therapist only; client logins stay client logins; the change
    ends their client assignments), `remove_access` (the login sees nothing,
    every session ends, Supabase refuses its sign-in; nothing is deleted)
    and `restore_access`, `reset_two_factor` (forgets the authenticator and
    ends every session; a team member sets up a new one at the next
    sign-in), `request_login_email` / `finish_login_email`.
  - Sessions now really end: `my_role()` also checks that the token's
    session still exists, so a removed or reset login loses all access at
    once rather than when its one-hour token runs out, and
    `session_is_current()` lets the app send that person back to the
    sign-in page straight away.
  - These functions change Supabase's own `auth` tables directly
    (`auth.sessions`, `auth.mfa_factors`, `auth.users.banned_until`) from
    the database, so the secret key is still not used for them. Checked to
    work on the local Supabase (same images as the hosted one). For the
    specialist to review.
  - Emails: invitations and resets are sent straight away (not through the
    outbox), through Resend, to any address (no allowed list since 3 Dec
    2026). Supabase
    makes the one-time link (`generateLink`, secret key); the link goes to
    our own `/set-password` page, which uses it only when the person presses
    "Continue" (email scanners that open links would otherwise use it up).
    Invitation links have no time limit (Mike, 3 Dec 2026): the email
    carries Pinnacle's own random key, and only its SHA-256 fingerprint is
    kept (`login_invitations`). The key works until the password is chosen;
    sending the invitation again replaces it, and removing access deletes
    it. On "Continue" the server checks the key (`open_invitation`, secret
    key only) and only then asks Supabase for a one-time link, used at once.
    Password-reset links work once, for one hour (Supabase's default "Email
    OTP Expiration"; if that is changed, change `LOGIN_LINK_HOURS` in
    `src/lib/server/login-emails.ts` to match). Wording in
    `src/lib/email/templates.ts` (`renderLoginEmail`), shown on the Emails
    page; draft for Mike.
  - Self-service "Forgotten your password?" on the sign-in page: always the
    same answer whether or not the address has a login. The database limits
    it to 3 an hour per address and 30 an hour in all, and refuses removed
    logins. The server's secret key may run `request_login_email` and
    `finish_login_email` for this, and nothing else; it still has no table
    rights. Supabase allows a password change only after two-factor
    login when it is switched on, so a team member's reset asks for their
    code first; if the phone is lost too, an Admin resets two-factor first.
  - Pages: `/team/accounts` ("User access", formerly "Team and logins": team, client logins,
    removed; create a login by emailed invitation, or with a password for
    invented test logins at addresses email cannot reach during the build),
    `/team/accounts/[id]` (one login: access level, send the invitation
    again or a reset link, reset two-factor (tick to confirm it is really
    them), remove or give back access, the login emails sent to them),
    `/set-password`, `/forgot-password`. The client hub links to the
    client's login page.
  - Tests: 210 with a test database (`team.test.ts`: 9 database tests;
    login email wording: 2). The test helpers' stand-in auth schema gained
    sessions; `psqlAs` now signs in with a session. Build and lint pass.
  - Checked end to end on 3 Dec 2026 against a full local Supabase (all
    nine migrations applied by Supabase itself), in a real browser, with a
    stand-in for Resend: invitation emailed and accepted (after a "scanner"
    opened the link), password rules, new Admin sets up two-factor, a used
    link refused, refused invitation outside the allowed list, Admin to
    coach and back (and the coach turned away), your own page offers no
    changes, two-factor reset signs the person out at once and makes them
    set up a new authenticator, self-service reset (same answer for an
    unknown address, no email to it; code asked first; old password stops
    working), remove access (signed out at once, sign-in refused, listed
    under "Access removed") and give it back, a reset to an address off the
    allowed list refused plainly, the record of login emails, no email with
    results (42 of 42 checks). Screenshots: `/mnt/project-files/step10/`.

- Design refinement pass (3 Dec 2026, branch `claude/project-thread-4hfbw5`,
  built on step 10's branch; no migration). Mike asked for a whole new look
  rather than tweaks ("custom designed, not Claude-ish"). He approved four
  concept screens (`/mnt/project-files/design-pass/`), taken from the
  pre-program report, with one change: the survey never shows section or
  domain names.
  - Surfaces (`globals.css`): every page sits on `surface-dark` (black:
    sign-in, survey), `surface-light` (light: the team's working area) or
    `surface-slate` (slate-blue: client portal). Pages use the colour words
    `ink`, `canvas`, `muted`, `panel` (for example `text-muted`,
    `border-ink/15`), so one form or table looks right on any surface. Shared
    styles: `heading-1/2/3` (Nohemi), `eyebrow`, `link`, `button`,
    `button-quiet`, `field`, `table`, `notice`, `marker` (the report's violet
    ring).
  - Frames (`frame.tsx`): team pages have a black side menu (Program /
    Settings, current page marked with a filled ring; `nav-links.tsx`);
    the client portal is slate with the report's textured photograph;
    sign-in, password, two-factor and no-access pages (`AuthFrame`) show the
    report cover beside a black panel. The logo is the supplied file.
  - Survey: one statement per page, large Nohemi type, five answer tiles,
    progress line with the ring marker. Choosing an answer saves it and moves
    on; Previous/Next; keys 1 to 5 answer. Section and domain names stay on
    the server (the page receives only the statements). Every statement stays
    in the form, so submitting still sends every answer; an unanswered one is
    shown rather than submitted.
  - Clients page: four headline figures (clients; latest assessment not
    started, in progress, submitted). Portal: a card per assessment, the
    released report first.
  - Checked on 3 Dec 2026 against a full local Supabase in a real browser:
    Admin sign-in with two-factor, campaign started, client answered all 70
    by keyboard (autosave, resume at statement 42 after leaving), submitted,
    report released, portal shows both cards; phone width checked. Build,
    lint and 130 tests pass. Screenshots: `/mnt/project-files/design-pass/`.
  - Loading screen (3 Dec 2026, after the merge): Mike's white Pinnacle
    symbol (`public/brand/pinnacle-symbol-white.png`, his file, cropped to the
    artwork) used as a CSS mask; the brand violet rises through it from the
    bottom and fades, every 1.8 seconds (`loader.tsx`, `.loader-*` in
    `globals.css`). Replaces every "Loading…" text. With reduced motion set,
    it breathes instead of rising. Recording: `/mnt/project-files/design-pass/loader/`.
  - Not changed: the report PDF (it already matches Mike's Evolve report)
    and the email wording.

- Step 10 and the design pass merged together to `main` on 3 Dec 2026
  (PR #18, one production deploy).
- Follow-ups from Mike, 3 Dec 2026 (one pull request, to merge with step 11):
  - Delete a client profile made by mistake: Admins only, and only while
    the profile is empty (no answer ever saved, no report released).
    Database function `delete_empty_client` (migration
    `20261207010000_delete_empty_client.sql`) removes the profile with its
    login, cohort places, unanswered assessments and their notification
    records, coach assignments and any prepared login. Anything with real
    content is still kept for good. Button: client hub, "Delete this client"
    (tick box to confirm).
  - "Release the report" is a full button wherever it appears (report page,
    client hub; cohort page for campaign assessments). "View the released
    copy" and "Withdraw" are outlined buttons.
  - Reports open in a new browser tab (team links to a report, the released
    copy, and the client's "Read your report").
  - Email to any address: the allowed list (`EMAIL_ALLOWED_RECIPIENTS`) is
    gone, so invitations, resets and notifications go to whatever address
    an Admin enters. The Netlify value is now ignored. See Settings and
    the note for the security specialist under Open items.
  - Checked against a full local Supabase in a real browser: profile with a
    login deleted (both gone, tick box required); no Delete for a client
    with answers; release from the client hub. 212 tests pass. Screenshots:
    `/mnt/project-files/delete-and-release/`.

- Polish before the handover (3 Dec 2026, Mike's sweep of the live site;
  on the branch with the loading symbol, PR #21's work, to go live with
  step 11). Migration `20261208010000_email_library_and_deleting_logins.sql`.
  - Emails page is a template library (Mike's second round, 3 Dec 2026):
    the six built-in emails grouped (to clients, to the team, logins) plus
    "Added emails", each line with an edit (pencil) and delete (bin) icon.
    A built-in's bin restores its original wording once changed; it cannot
    be deleted. "New email" (`/team/emails/new`) adds one. Each email page
    (`/team/emails/[id]`, a built-in kind or an added email's id) has a
    Tiptap formatting editor (sizes, bold, italic, underline, lists, links,
    merge tags, buttons that lead to the sign-in page, the client portal,
    the team dashboard, a login link (login emails only) or any https
    address) and a live preview. The message is stored as the editor's
    document (`src/lib/email/doc.ts`: `cleanDoc` checks it, `render`
    builds the HTML and text with inline styles; no HTML is stored).
    Sign-off and small print are now part of the message. Tables:
    `email_templates` (a built-in has a row only once changed) and
    `email_merge_tags` (Admins' own merge tags; one still used cannot be
    deleted). Checks (`checkTemplate`): known merge tags only, no results,
    the house terms; login emails must keep their login-link button.
  - Sending an added email (Mike chose "A"): its page has a Send step:
    choose a cohort, then all or some members with a login (removed logins
    excluded). The app prepares each copy; `queue_custom_emails` (Admins
    only) checks membership and logins and queues them; delivery sends the
    prepared copy. Recorded emails show them by name.
  - Test addresses are never emailed (asked for once the live database had
    the fake test data, 3 Dec 2026): example.com/.org/.net and anything
    ending .test, .example, .invalid or .localhost are recorded as held,
    never handed to Resend, so they cannot bounce or use up the daily
    limit (`isTestAddress`, in all delivery and login emails). The Send
    step labels them.
  - Round 3 (Mike): template rows are one thin line each (recipients show
    when you point at a name); the platform's merge tags fold away;
    recorded emails show 20 thin lines a page, with Newer/Older pages and
    a choice of 20, 50 or 100 a page (`?page=`, `?per=`). "Team and
    logins" is now "User access" in the menu and on its pages.
  - Narrative library page (`/team/content/narratives/[id]`) reads one
    domain at a time: the 17 domains listed by section beside it (a
    wrapped list on phones), each score range one line showing the start
    of its narrative, opening to the whole narrative (or its edit box in
    a draft); previous and next domain at the foot. `?domain=` and
    `?range=` open a given one.
  - Narratives editable at any time (Mike, 3 Dec 2026). Migration
    `20261208020000_edit_narratives_any_time.sql`: published libraries
    accept wording changes (still no adding, removing or moving
    narratives); `narrative_changes` records each change with the wording
    it replaced, who and when (Admins read it). The library page shows an
    edit box for every narrative and "Last changed … by …".
  - Merge tags are only the platform's client details ({first name},
    {cohort name} and so on); Admins add none of their own (Mike chose, 3
    Dec 2026: words are typed and links made in the editor). The editor
    calls them "Client details"; the Emails page no longer has a merge
    tags section. "Attach file" in the editor's toolbar uploads a file
    (PDF, Office, text, CSV or image, up to 4 MB) and links the selected
    words to it. Migration `20261208030000_email_files.sql` makes the
    public `email-files` storage bucket (Admins upload and remove; anyone
    with the link can download, so shareable material only, never
    results). Server actions accept up to 5 MB (`next.config.ts`;
    Netlify's own limit on one request is 6 MB). Files stay stored when
    the email is deleted.
  - Selected text everywhere is highlighted in the brand violet with white
    text (`::selection` in `globals.css`, Mike).
  - Round 4 (Mike): each narrative reads as text with an Edit button;
    the "a high score is the healthy end" line is gone from the domains
    page (the setting stays in the database; it changes no score or
    report, and only adds "Lower is healthier" under Neuroticism in
    Analytics). Analytics: the pre/post dot chart is its own wide column
    with a 0 to 100 scale and score range marks, larger dots and a violet
    bar; the "Score range moved" column is gone.
  - Recorded emails: one line each (when, email, to, status), opening to
    show the details and the email itself. Each email now keeps the subject
    and text it was sent with (`sent_subject`, `sent_text`, via
    `finish_email`); older ones show today's wording, and say so.
  - Team and logins: each client login names the client it belongs to (the
    "Mike Test" logins belonged to Avery Fairbrook, whose answers and
    released report are why Avery cannot be deleted); the coach and
    therapist section is reworded and its text is one size.
  - Delete a login for good (Mike chose, 3 Dec 2026): only once its access
    is removed, never your own; the client's profile, answers and reports
    stay (`delete_removed_login`). A team login that edited assessment
    content cannot be deleted (the content keeps its name).
  - Checked against a full local Supabase in a real browser (round 1: 18
    checks; round 2: 23 checks: formatting, merge tags, button targets,
    creating, sending to part of a cohort, saving and restoring a built-in,
    refusing to delete a merge tag in use, deleting, phone width; round 4:
    narrative read and edit views, merge tags of all three kinds with a
    file attached in the editor, saved and downloaded, the new Analytics chart with the fake
    cohorts loaded locally). 222 tests pass; build and lint pass. Screenshots:
    `/mnt/project-files/polish/` (round 2 files start `b2-`, round 4 `b4-`).

`SUPABASE_PUBLISHABLE_KEY` added in Netlify by Mike and checked, 30 Nov 2026.

- UX review changes (4 Dec 2026, branch `claude/project-thread-f06ccn`,
  stacked on the polish pull request; goes live with step 11). From the
  "Dashboard UX review" doc, the items Mike agreed:
  - An undo bar at the foot of every team page (`src/app/team/undo.tsx`,
    provided by `src/app/team/layout.tsx`). Two kinds: "later" waits 30
    seconds before doing the change (withdrawing a released report,
    deleting an added email); "done" makes the change and Undo puts it back
    for 30 seconds (removing a cohort member or a coach's client, saving
    coach report sections, removing someone's access, restoring a built-in
    email's wording, saving a narrative). A delayed change is cancelled if
    the tab closes; the browser asks first. Every bin asks "Are you sure?"
    in a small dialog first.
  - Cohort page: one table, a row per client and a column per campaign.
    User access: tabs (Team, Client logins, Coach access, Access removed)
    and "Create a login" at the top; coach access is one grid of tick boxes
    per coach with one Save. Risky buttons are outlined, not filled. Times
    show in the viewer's own time zone.
  - Emails: the pencil edits; added emails have a bin; edited built-ins have
    a curved arrow that restores the original wording; each line shows who
    receives it ("To: the client").
  - Clients page: search, cohort filter, sortable columns, a Report column
    ("Waiting to be released"); "Add a client" and "Add a cohort" are
    buttons at the top that open a small form.
  - Phone: the team menu is one slim row (Clients, Cohorts, Analytics) with
    "More" for settings and Sign out; tables become cards.
  - Portal header text is full brightness; tap targets at least 44 px on
    phones; sign-in errors are marked; "Show" on every password box.
  - "Needs your attention" at the top of the Clients page, for Admins
    (`src/app/team/attention.tsx`, `needsAttention()` in campaigns.ts).
    Rules agreed by Mike, 4 Dec 2026: a report submitted but not released;
    an assessment past its due date and not submitted; a login invitation
    not accepted after 7 days; a client in a started campaign who has not
    been sent it.
  - Analytics change stays as a percentage (Mike, 4 Dec 2026: "not every
    domain has a 100-point scale"). Each domain score is already a share of
    that domain's own scale, so the change is too; a test proves it for
    domains with different numbers of questions.
  - Checked: 137 tests pass (database tests not re-run: no database change
    in this work), build and lint pass, checked in a browser at desktop and
    phone width (restore and undo, delete and cancel, menu, search and sort).

- 5 to 6 Dec 2026: the UX-review work (PRs 21, 22, 24) went live. Netlify
  skipped that production deploy because the free plan's credits ran low;
  Mike upgraded Netlify to Personal ($9 a month) and the deploy was re-run.
- 6 Dec 2026, during Mike's two-sided test (findings log in the project
  files, e2e-test/findings-log.md), built at his request:
  - Sending to chosen clients. Setting up a campaign sends nothing; the
    cohort table has a tick box per client, "select all", and a label per
    campaign column (Not sent, Sent, Completed). "Send pre-program
    assessment to 3 clients" sends it to new ones; anyone who already has
    it gets the reminder email instead (a dialog says so first: Send / Go
    back); completed clients are left alone and cannot be ticked. Database:
    send_campaign_to (migration 20261209010000).
  - Live question sets. A draft is made live on its own page ("Make
    version 2 live", with a tick box); only live sets are offered when
    setting up a campaign, and the database refuses a campaign on a draft.
  - Consistency sweep: table column headings use the form-label style
    (small, muted, sentence case); tables, the emails list and the
    narrative list sit on the page's left margin (the white table panel is
    gone); bins line up with the row's first line.
  - Checked: all tests pass with the database tests, build passes, local
    Supabase run with screenshots at desktop and phone width.
- Client details (6 Dec 2026, Mike; branch `claude/project-thread-sh11vb`,
  migration 20261210010000). After his two-sided test Mike wanted a
  CRM-style record; for now just name, email and phone (his choice: "keep
  it simple"). A Details panel at the top of each client page; Admins edit
  it in a dialog ("Edit details"), coaches see it for their own clients,
  clients do not see it. Renaming a client happens here and also renames
  their login (email greeting). Every change is kept in
  `client_detail_changes` with the value it replaced, who made it and a
  `source` ("manual" today) so a future CRM, booking or invoicing
  connection fills the same fields and its changes show where they came
  from. All writes go through `update_client_details` (Admins only). The
  contact email is separate from the login email; the page notes when they
  differ. `ResultForm` gained `keep` so an editing form keeps what was
  typed after an error. Checked: 229 tests (5 new database tests), build,
  and a local Supabase run with screenshots in
  /mnt/project-files/client-details/. Merged to main 7 Dec 2026 as PR #26;
  the live database has the two new tables (checked in Supabase).
  Follow-up, PR #27 (7 Dec 2026, Mike: clients and logins must read as one
  record; agreed all four changes): (1) the Login section on a client page
  sends a login invitation to the email in their Details in one click,
  and shows "Invitation sent, not yet accepted" or "Has a login"; (2) "Add
  a client" takes email, phone and a tick box to email a login invitation
  at once (unticked by default); (3) the Clients list has a Login column
  (Admins only: No login, Invitation sent, Has a login, Access removed);
  (4) Create a login lists every client, those without a login first and
  those with one greyed out, with "+ A new client" at the top; an
  existing client's login takes the client's own name, and their email
  fills in. Creating a login for a client with no email in Details saves
  the login address there. User access links every client login to its
  client record. Login moved below Coaches and therapists on the client
  page (Mike: administrative goes last). No database change. Merged 7 Dec
  2026. PR #28 (merged 7 Dec 2026): a form in a box (Edit details, Add a
  cohort) closes once saved; on the cohort page only the pressed send
  button shows "Sending…", in its own style.
- Ori's two suggestions (8 Dec 2026, Mike agreed), on branch
  `claude/project-thread-vjw4oz` (PR #30), not yet merged:
  - Survey: the five answer buttons stay on one fixed line whatever the
    length of the statement. Every statement sits in the same grid cell
    (the others invisible), so the space above the buttons is sized for
    the longest statement; only the words fade in. Checked: the buttons'
    position is identical for all 70 statements at desktop, tablet and
    phone widths.
  - Magazine-style report reader: built, then set aside by Mike (8 Dec
    2026: "still a lot of work to do here. May not be a good idea after
    all"). Reports are shown as before. The work in progress is saved on
    branch `claude/magazine-report-reader-wip` (not for merging): a
    PDF.js page-by-page reader with a page-turn effect, a full-screen
    reader for team and clients, "Reading view" and "Book view".
    Mike's objections to that version: Reading view still scrolls, so
    scrolling plus arrows is two ways of moving at once; Book view on a
    laptop is still too small to read. The underlying limit: the
    report's body text is 8.4 pt, so a whole A4 page on a laptop shows it
    at about 8 px (comfortable reading needs about 15 px). Any future
    attempt has to solve that first (for example a reflowing web version
    of the report, which is a separate decision as the report must match
    the Evolve PDF).
- Client page redesign (8 Dec 2026, Mike: too much scrolling, lines of
  text, underlined links; PR #31, merged 8 Dec
  2026). The page now uses the whole screen width (Frame `full`): the
  name with initials and tags (client since, invented person, login
  state); a row of seven programme steps (joined, pre sent / submitted /
  released, post sent / submitted / released) that stacks on a phone; a
  profile panel on the left (contact, cohort, coaches with their open
  report sections as tags, login, and "Delete this client" in a dialog);
  the assessments on the right as cards with a progress ring, dates and
  buttons (Release the report, Open report, Send reminder). Name, email
  and phone are edited in place: a pencil on hover, click to type, Enter
  or clicking away saves, Escape cancels (`saveClientField` keeps the
  other two details and goes through `update_client_details`, so every
  change is still recorded). The "Edit details" dialog, the changes list
  and the cohort dates are gone from the page (Mike; the history is still
  kept in `client_detail_changes`). No database change. Checked against a
  full local Supabase in a real browser at laptop and phone width, as an
  Admin and as a coach. Note: a stale `.next` cache once served old CSS
  locally; a clean build fixed it.
- Cohorts pages redesign (8 Dec 2026, Mike: plain lines of text, dates
  and client counts blending together; branch `claude/project-thread-gasuxn`,
  PR #32, merged 8 Dec 2026). Same visual language
  as the client page, whole screen width. Cohorts page: four count tiles
  (under way, upcoming, reports to release, past due date; the last two
  edged in violet when above zero), a small Active / Past menu (Active:
  under way, then upcoming soonest first; Past: finished, most recent
  first; `?show=past`), then the cohorts as cards in one grid.
  A card shows a phase label, the dates as two calendar leaves, a bar for
  how far through the programme it is ("Week 6 of 26", "Starts in 9
  weeks"), members' initials and count, a ring for each assessment (how
  many completed, reports released), and what is waiting on the team; the
  whole card opens the cohort. A cohort's page: Programme, Pre-program and
  Post-program side by side (ring, breakdown, reports released, question
  set, due date saved in the card; a campaign not set up shows its set-up
  form in a dashed card), then the clients table in a panel with initials,
  labels and same-height buttons. Phases come from the dates
  (`src/lib/campaigns/phase.ts`, tested). No database change. Checked
  against a full local Supabase in a real browser at laptop, wide screen
  and phone width, as an Admin; bottoms of side-by-side cards measured
  equal.
- Analytics redesign (8 Dec 2026, Mike: no grey explanatory text, no row
  of cohort links, one strong figure at the top; PR #33, merged 8 Dec
  2026). One list chooses the group (All cohorts by default); "+ Compare
  with" adds a second list, and × stops comparing. The choice is kept in
  the address (`?a=<cohort>&b=<cohort>`; the old `?view=<cohort>` still
  works). At the top, a panel of headline figures: clients (matched pairs,
  with a "Small group" tag under 5), domains up (of 17), and the largest
  rise with its domain. Each section is a white panel; the legend is two
  tags; "Lower is healthier" is a tag. A comparison shows both groups'
  figures side by side, then pre, post and change under each group; on a
  phone only the change. Removed: the intro line, "Based on N clients…",
  the left-out counts, the formula note, the cohort start date. The view
  is in `analytics/view.tsx` (drawn from figures alone), the lists in
  `analytics/group-picker.tsx`. No database change.
- Clients page redesign (8 Dec 2026, Mike: a boring list of names in grey
  text, a Report column that did not say which report, and a Login column
  that does not belong in this view; PR #35, merged 9 Dec 2026). Same visual language as the client and cohort pages, whole
  screen width. Four count tiles (clients, awaiting answers, reports to
  release, past due date). "Needs your attention" is a white panel with a
  label and a button for each line, and is left out when nothing is
  waiting; it is grouped by task (Report to release, Past due date,
  Assessments not yet sent, Invitations not accepted), each under a
  proper heading with a count (no status labels as headings), and
  each line has its own columns: client, assessment, cohort, the date that
  matters (Submitted, Was due, Invited) and a button; Pre-program is a
  Pinnacle light blue label and Post-program a violet one, cohorts in
  gray-blue (Mike, 8 Dec 2026:
  no more facts joined by commas). `needsAttention` now returns the
  assessment, cohort and date as separate fields. The list is a white panel with a search box, the cohort list
  and quick filters (All, Report to release, Awaiting answers, No
  assessment sent, each with its count). Each row: initials, name, cohort
  as a tag, then a Pre-program and a Post-program column with one label
  each: Not sent, Sent not started, 32 of 70 answered, Report to release
  (violet) or Report released (black), with "past due date" in the label
  when late. A report label opens that report; the rest of the row opens
  the client. The Login column is gone (Mike's call; it was added on 7 Dec
  in PR #27, and a client's login still shows on their own page and in
  User access). `listClients` now returns each client's latest pre and
  post assessment instead of one "latest" and no longer reads logins. The
  labels come from `src/lib/campaigns/client-list.ts` (tested). No
  database change. Checked against a full local Supabase in a real browser
  at 1280, 1440, 1920 and phone width, as an Admin; edges and row centres
  measured level.

- Coach and therapist dashboard (8 Dec 2026, PR #36, merged to `main` 9 Dec
  2026 together with PRs #30 and #35 in one deploy, `54607e1`). Mike approved the mock-up
  (draft PR #34, not to be merged) and answered five questions; he
  confirmed coaches see only assigned clients and Admins read coaches'
  conversations about clients.
  - `supabase/migrations/20261211010000_coach_dashboard.sql`: coaches of a
    client see all of its results (`can_see_result`), release and withdraw
    its reports and read the released copy (`can_release_for`); the
    `coach_sections` table is gone. New tables `client_notes` (subject and
    note, author's name kept), `conversations` (about one client, or
    between two team members), `messages` and `conversation_reads`. Notes
    and messages are written only through `add_client_note` and
    `send_message`, and are never changed or deleted (trigger). Read-only
    helpers: `team_directory`, `client_team`, `client_has_login`,
    `team_activity` (a coach's own, or any coach's for an Admin; never a
    private conversation between two other people) and
    `team_member_totals`. `delete_empty_client` now keeps a client the team
    has written about.
  - App: `/team/dashboard` (coach home; sign-in sends coaches there),
    `/team/dashboard/clients/[id]` (one client: steps, assessments with
    Release / Open report / Send reminder, notes library, conversation,
    who works with them), `/team/coaches/[id]` and
    `/team/coaches/[id]/clients/[clientId]` (Admin's view, "Open dashboard"
    on User access, Coach access tab), `/team/messages` (everyone's
    conversations, new message to a team member or about a client; Admins
    have it in their menu too). User access's coach tab lost its
    report-section tick boxes. Server code `src/lib/server/team.ts`; pure
    logic (steps, card label, notes paging and search) in
    `src/lib/team/caseload.ts`, tested.
  - Tests: 246 pass with a test database (`coach-dashboard.test.ts`: 9 new
    database tests; release, access and campaign tests updated for the new
    rule). Checked against a full local Supabase in a real browser (38
    checks: coach lands on dashboard, notes paging, search, author filter,
    writing a note, messaging, a coach releasing a report and opening the
    full PDF and the released copy, private conversations hidden from
    Admins, another coach's client not found, phone width). Screenshots in
    the project files, `coach-dashboard/built/`.
  - Not built (asked for later if wanted): email or on-screen alerts when a
    message arrives; editing a note (notes are a permanent record); file
    attachments on notes; booking.

- Audit before testers (9 Dec 2026): the Claude Doc "Platform audit before
  testers" (https://claude.ai/artifact/8fYTwKVFjNsNJ4c4XF95oD) lists T1–T20
  things testers would trip over and S1–S10 groundwork for the later
  modules. Mike agreed the recommended first batch and answered: "program"
  (American spelling) everywhere; email alerts for new messages, yes;
  stay on Supabase's free plan, with a reminder to sign in every 5 days
  (it pauses a project after 7 quiet days; a paused project is restored
  with its data from the Supabase dashboard); no "kinds of notes"; note
  templates later (groundwork only); T2 dropped (the current survey will
  be retired).
- First batch of fixes (9 Dec 2026, branch `claude/project-thread-q1zmlp`,
  not merged). Migration `20261212010000_first_batch_fixes.sql`:
  - One email address per client (Mike, 9 Dec 2026: Admins only, in a
    settings panel): the client page shows the email read-only for
    everyone; an Admin changes it in User access on the client's login
    page ("Email address"), which changes the login and the client record
    together (through Supabase's admin API, put back if saving fails). A
    client without a login gets a "Create a login" button instead. A
    client with a login cannot be left without an email. Admin-only helpers `client_login`, `email_has_other_login`.
  - Coach or Therapist (Mike, 9 Dec 2026: "people should be labelled as
    what they are"): a fixed label per person in `team_titles`, set only
    by an Admin with the access level (Admin, Coach, Therapist) on the
    login page or when creating the login (`set_team_title`). No row means
    Coach. Shown as a tag beside the name on the client page, Coach
    access, messages, notes and the menu; there is no per-client choice. `on_client_team`
    names the old `can_release_for` question (which stays, for releasing).
  - Messages: an email alert ("New message", the seventh built-in email,
    wording editable on the Emails page) to each other reader of a
    conversation, once until they have read it; never the message itself.
    An unread count beside Messages in the menu (`unread_conversations`).
    "New message" is one form: choose the client, write, send (Mike,
    9 Dec 2026: every message is to the team and about a client; no
    "to a team member" choice, and no "Message Cole" button on a coach's
    dashboard). Older private conversations stay readable to their two
    people; the database still allows them, so a later screen could
    bring them back without a migration.
  - The small grey headings above page titles ("Settings", "User access",
    "Summit", "Client", "Cohort" and so on) are gone (Mike, 9 Dec 2026).
    Where one carried information it became a tag: Coach or Therapist on
    a coach's dashboard, Pre- or Post-program on the report page.
  - "Assessment submitted" now leads to the client's page:
    `/team/go/client/[id]` sends an Admin to the client page and a coach
    to their own view of the client.
  - Releasing a report waits 30 seconds with Undo. Released PDFs are kept
    as files in the private Storage bucket `released-reports`
    (`client/assessment/random.pdf`); the database keeps the path and the
    SHA-256 fingerprint, `release_report` checks the file is there and the
    right size, and the app checks the fingerprint when serving it.
    Reports released before this keep their copy inside the database.
    Files are never changed or removed (no rule allows it).
  - Report page: opens in the same tab, a back button to where it came
    from (`?from=`), "Open PDF" on phones, no technical footer.
  - Cohort page: a "Send to N clients not yet sent" button on each
    assessment card (30 seconds with Undo), "Waiting on the team" counts
    what is still to send and clients without a login, a "No login" tag
    in the client list, and "Program" (not "Programme").
  - Client page: Add to cohort, and assign or remove coaches and
    therapists (remove with Undo), in place.
    Initials ignore bracketed text.
  - Analytics explains its empty state.
  - Note templates groundwork: table `note_templates` (Admins add and
    retire, the team reads), `client_notes.template_id`,
    `add_client_note(..., p_template_id default null)`. No screens yet.
  - Tests: 257 pass with a test database (`first-batch.test.ts` new;
    release tests updated for files). Checked on a full local Supabase in a
    real browser at laptop and phone widths: email change moving the
    login and the invitation going to the new address, add to cohort,
    send with Undo, message alert emails and the unread count, release
    with Undo storing the file and the client downloading it with a
    matching fingerprint, coach redirect; after Mike's 9 Dec feedback, the
    read-only email, the Admin email change and the fixed labels. Screenshots in the project
    files, `first-batch/`.

## Next steps

1. Merge the first batch when Mike says (one production deploy; Supabase
   applies the migration and creates the storage bucket).
2. Second batch from the audit: one client page for every role (S1) with
   T5, T12, T14 and T17; the Settings pages in the new style; the phone
   menu on one line.

## Open items

- Therapy notes (8 Dec 2026): notes and messages may hold sensitive
  therapeutic information. Before any real client data they need the
  security specialist's review and the lawyer's view (which privacy laws
  apply, how long notes are kept, whether clients may ask to see them).
  Today they are stored like everything else (encrypted at rest by
  Supabase, readable only through the access rules).

- Real person before the security review (Mike, 6 Dec 2026): Mike's
  colleague Orri Helgason is being set up as a test client with his real
  name and email (the rest invented, by choice). His answers will also be
  real. The platform still labels every client "invented person"
  (`clients.is_fake` is forced true). Remove his profile, or flag it to the
  specialist, before real clients start.

- Nohemi font and logo files: supplied by Mike (30 Nov 2026) and in use.
  Nohemi's licence forbids modifying the font files.
- Post-program report: when a pre and post score are within a few points,
  their two labels above the bar overlap (the example has no such case).
- The appendix scale says "Neither Agree or Disagree" (copied as in the
  original; "nor" would be correct). For Sharon with the other wording.
- Report wording for Sharon: the edits to the copied text (template
  `sources`), and some narratives in the library that mix US and
  British spelling. The old Psychological Health part 2 docx says
  "Psilocybin-assisted", against the house terms.
- Inner Leadership question stem: not being changed (Mike, 9 Dec 2026:
  the current survey will be retired).
- Supabase free plan: a project pauses after 7 days with too little
  database activity. Mike gets a reminder every 5 days to sign in. Free
  plan database limit 500 MB; report PDFs now go to Storage, which has its
  own allowance (check the pricing page before relying on a figure).
- After a login's email changes on the client page, Supabase does not
  email the old address; the specialist may want a notice sent there.
- Survey answer scale: only the end labels are confirmed (1 strongly
  disagree, 5 strongly agree); labels for 2 to 4 are not shown until confirmed.
- Invitation links never expire (Mike's choice, 3 Dec 2026). The trade-off
  for the specialist to note: until the person has chosen a password,
  anyone holding that email could use the link. Sending the invitation
  again or removing access cancels the old link.
- For the specialist: the team management functions edit Supabase's
  `auth` tables directly; "Forgotten your password?" takes slightly longer
  when the address has a login (it sends an email), a small timing clue;
  Supabase's own minimum password length is still its default (the app
  asks for 12).
- Clients' two-factor login is offered, not required (confirmed by Mike,
  30 Nov 2026).
- For the security specialist: Supabase's sign-in limit is per address
  (150 password attempts per 5 minutes); no per-account lockout yet. Idle
  sign-out is enforced by the app (Supabase's own session limits are a paid
  feature).
- Emails (approved by Mike, 1 Dec 2026): invitation and reminder to the
  client; "assessment submitted" to every Admin and the client's coaches
  (names the client, never results); "report ready" to the client on
  release. Subjects in title case (Mike).
- For the security specialist: since 3 Dec 2026 there is no email allowed
  list (Mike's decision: "just make it an open list"). Any Admin can invite
  or email any address from the dashboard, so "invented people only" before
  the review is kept by the team, not enforced by the code. The dashboard
  wording still says so.
- A client added to a cohort after a campaign started gets it only when an
  Admin presses "Send" on the cohort page (deliberate, so nothing is sent
  by surprise).
- The three assessments seeded in step 2 have no campaign; they can stay
  as test data.
- Analytics: no export (CSV) yet, and small groups are shown with a note
  rather than hidden; both easy to change if Pinnacle wants.
- Lawyer: which privacy laws apply; data region
- Before real data: specialist security review, penetration test, a review gate
  on automatic database deploys
