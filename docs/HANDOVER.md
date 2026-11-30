# Handover: Pinnacle Assessment Platform

Status as of 30 Nov 2026 (end of the content-loading session). Read `CLAUDE.md` first (rules and decisions), then this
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
- Fixed report text (introductions, How to Read, section intros, summary
  questions) for the pre and post templates is in the two Evolve example PDFs
  Mike supplied; not yet extracted into the repo.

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

## Next steps

1. Mike: merge the "load the questions and narratives" pull request (one
   Netlify production deploy; Supabase then creates and fills the tables).
   Afterwards the Table Editor should show sections (4), domains (17),
   question_sets (1), questions (70), narrative_libraries (1), narratives (85).
2. Step 2, part 3: a plain survey page and a plain report page using fake
   clients only. Needs a decision on how the app reads the content tables
   before logins exist (see Open items).

## Open items

- Nohemi headline font files (Mike to supply; do not substitute)
- Pinnacle logo asset file (Mike to supply; never recreate)
- Inner Leadership question stem (see Content)
- How the app reads content before logins exist (step 2, part 3): either a
  server-only Supabase key kept in Netlify's environment variables, or
  public read rules on the content tables. Recommendation: server-only key,
  because the narratives are Pinnacle's intellectual property.
- Email-sending service (choose at build step 6)
- Lawyer: which privacy laws apply; data region
- Before real data: specialist security review, penetration test, a review gate
  on automatic database deploys
