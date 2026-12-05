# Fake test data

Invented data for browsing the dashboard and spotting errors: three past
Summit cohorts (March, June and September 2026, each marked "(fake)") of six
invented clients, and one invented coach per cohort. Every client has been
through the whole journey: login invitation, pre-program survey (saved in
one or two sittings; one late client per campaign, with reminders), the
report released, the post-program survey, and that report released. Every
email those steps would cause is recorded on the Emails page, marked
"Test data: recorded only. No email was sent." No email was ever sent.

- The plan: `src/lib/test-data/plan.ts` (people, dates, answers). Scores come
  from the real scoring engine and reports from the real report code.
- Tests: `plan.test.ts` (no database) and `load.test.ts` (loads and removes
  it on a test database and checks what each person sees).
- Every row has an id starting `5eed`. The logins use `example.com`
  addresses and have no password, so nobody can sign in as them.
- Coaches: Elena Marsh (March; Attachment and Psychological Health opened),
  Tobias Reyne (June; all four sections), Clara Whitfield (September; none).

Loaded into the live database on 3 Dec 2026.

## Removing it (before real client data arrives)

Open the Supabase SQL editor, paste `remove.sql`, run it. It removes every
test-data row and anything the team later hung off it (a re-released
report, a test-data client added to another cohort, a login made for a
test-data client). Nothing else is touched. The table rules that normally
keep released reports and scores forever are paused only inside that one
transaction.

## Loading it again

Loading needs the release PDFs, which only the app's server can draw, and
the live database cannot be reached from Claude's cloud machine. So it went:

1. A temporary, key-protected page (`src/app/test-data/[part]/route.ts`,
   removed again after loading; see the git history) served the data from
   the branch's free Deploy Preview.
2. `fetch.sql`, run in the Supabase SQL editor, had the database fetch it
   with the `http` extension (switched off again afterwards).
3. `load.sql` wrote it all in one transaction and checked every rule the
   database would normally check on submit and release; it undoes
   everything if one fails, and refuses to run if the live content
   (domains, questions, narratives in use) differs from `content/`.

To repeat: restore the route on a branch with a new key fingerprint, open a
draft pull request for its Deploy Preview, then run `fetch.sql` (with the
preview's address and the key) and `load.sql`.
