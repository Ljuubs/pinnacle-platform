-- Clients, assessments, answers and scores: the "activity" side of the
-- database. A client is the centre of every record, so future modules (CRM,
-- booking, eSignature and so on) attach to public.clients.
--
-- Access: row-level security is on for every table with no policies, so
-- nothing here can be read or changed through the public (publishable) key.
-- Until logins exist (build step 3), only the app's server reaches these
-- tables, using the private secret key, which Supabase maps to the
-- service_role database role. Role rules for Admins, coaches and clients come
-- with logins.

-- Fake data only until the security review. The is_fake check makes the
-- database itself refuse a real client; removing it later is a deliberate,
-- visible change.
create table public.clients (
  id uuid primary key default gen_random_uuid(),
  display_name text not null check (btrim(display_name) <> ''),
  is_fake boolean not null default true check (is_fake),
  created_at timestamptz not null default now()
);

-- One person asked to complete one question set once. The subject (who the
-- assessment is about) and the respondent (who answers) are stored separately,
-- so 360° feedback can be added later without a rebuild. Today they are always
-- the same client.
create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  subject_client_id uuid not null references public.clients (id),
  respondent_client_id uuid not null references public.clients (id),
  question_set_id uuid not null references public.question_sets (id),
  kind text not null check (kind in ('pre', 'post')),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create index assignments_subject_idx on public.assignments (subject_client_id);
create index assignments_respondent_idx on public.assignments (respondent_client_id);

-- Raw answers, kept forever: scores can always be recalculated from them.
create table public.answers (
  assignment_id uuid not null references public.assignments (id),
  question_id uuid not null references public.questions (id),
  answer smallint not null check (answer between 1 and 5),
  answered_at timestamptz not null default now(),
  primary key (assignment_id, question_id)
);

-- One score per domain per formula. A formula change adds new rows under the
-- new formula version; existing rows never change.
create table public.domain_scores (
  assignment_id uuid not null references public.assignments (id),
  domain_id text not null references public.domains (id),
  formula_version text not null check (btrim(formula_version) <> ''),
  question_count smallint not null check (question_count > 0),
  -- Sum of the answers after any reverse scoring. With the count, this is the
  -- exact score, so nothing is lost to rounding.
  raw_sum smallint not null,
  -- The score to the nearest tenth, for display only.
  display_score numeric(4, 1) not null check (display_score between 0 and 100),
  -- Chosen from the exact score: 1 = ≤20, 2 = >20–40, 3 = >40–60, 4 = >60–80, 5 = >80.
  score_range smallint not null check (score_range between 1 and 5),
  scored_at timestamptz not null default now(),
  primary key (assignment_id, domain_id, formula_version),
  check (raw_sum between question_count and 5 * question_count)
);

-- Rules enforced in the database, so no screen or script can bypass them.

-- An answer must be to a question in the assignment's own question set, and
-- answers can only be added or changed until the assessment is submitted.
create function public.check_answer()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  a public.assignments;
begin
  select * into a from public.assignments
  where id = (case when tg_op = 'DELETE' then old.assignment_id else new.assignment_id end);
  if a.completed_at is not null then
    raise exception 'This assessment has been submitted; its answers are kept as they are.';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  if not exists (
    select 1 from public.questions q
    where q.id = new.question_id and q.question_set_id = a.question_set_id
  ) then
    raise exception 'That question is not part of this assessment.';
  end if;
  return new;
end;
$$;

create trigger answers_check
before insert or update or delete on public.answers
for each row execute function public.check_answer();

-- Stored scores never change or disappear.
create function public.prevent_score_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Stored scores cannot be changed or deleted; a new formula adds new rows.';
end;
$$;

create trigger domain_scores_keep
before update or delete on public.domain_scores
for each row execute function public.prevent_score_changes();

-- A submitted assessment stays submitted, and keeps its client and questions.
create function public.prevent_assignment_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.completed_at is not null then
      raise exception 'A submitted assessment cannot be deleted.';
    end if;
    return old;
  end if;
  if old.completed_at is not null then
    raise exception 'A submitted assessment cannot be changed.';
  end if;
  if new.subject_client_id <> old.subject_client_id
     or new.respondent_client_id <> old.respondent_client_id
     or new.question_set_id <> old.question_set_id then
    raise exception 'An assessment cannot be moved to another client or question set.';
  end if;
  return new;
end;
$$;

create trigger assignments_keep
before update or delete on public.assignments
for each row execute function public.prevent_assignment_changes();

-- Submitting is one step: every answer and every domain score is saved and
-- the assessment is marked complete together, or nothing is saved at all.
-- The app's server works out the scores with the tested scoring engine and
-- passes them in; the database then checks them against the answers.
-- It runs with the database owner's rights (security definer), so this
-- function is the only way answers and scores can be written at all.
create function public.submit_assessment(p_assignment_id uuid, p_answers jsonb, p_scores jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.assignments;
begin
  select * into a from public.assignments where id = p_assignment_id for update;
  if not found then
    raise exception 'No such assessment.';
  end if;
  if a.completed_at is not null then
    raise exception 'This assessment has already been submitted.';
  end if;

  insert into public.answers (assignment_id, question_id, answer)
  select p_assignment_id, (x ->> 'question_id')::uuid, (x ->> 'answer')::smallint
  from jsonb_array_elements(p_answers) as x
  on conflict (assignment_id, question_id) do update set answer = excluded.answer, answered_at = now();

  if (select count(*) from public.answers where assignment_id = p_assignment_id)
     <> (select count(*) from public.questions where question_set_id = a.question_set_id) then
    raise exception 'Every question must be answered before the assessment is submitted.';
  end if;

  insert into public.domain_scores
    (assignment_id, domain_id, formula_version, question_count, raw_sum, display_score, score_range)
  select p_assignment_id, x ->> 'domain_id', x ->> 'formula_version', (x ->> 'question_count')::smallint,
         (x ->> 'raw_sum')::smallint, (x ->> 'display_score')::numeric, (x ->> 'score_range')::smallint
  from jsonb_array_elements(p_scores) as x;

  -- Every domain asked about in this question set has exactly one score, and
  -- each score's count and raw sum agree with the answers just saved.
  if exists (
    select 1
    from (
      select q.domain_id, count(*) as n,
             sum(case when q.reverse_scored then 6 - ans.answer else ans.answer end) as total
      from public.answers ans
      join public.questions q on q.id = ans.question_id
      where ans.assignment_id = p_assignment_id
      group by q.domain_id
    ) expected
    full join (
      select domain_id, question_count, raw_sum
      from public.domain_scores where assignment_id = p_assignment_id
    ) saved on saved.domain_id = expected.domain_id
    where saved.domain_id is null or expected.domain_id is null
       or saved.question_count <> expected.n or saved.raw_sum <> expected.total
  ) then
    raise exception 'The scores do not match the answers.';
  end if;

  update public.assignments set completed_at = now() where id = p_assignment_id;
end;
$$;

-- Row-level security on, no policies (see the note at the top).
alter table public.clients enable row level security;
alter table public.assignments enable row level security;
alter table public.answers enable row level security;
alter table public.domain_scores enable row level security;

-- Only the server (service_role) may submit. Supabase lets the public roles
-- run new functions by default, so that is switched off explicitly.
revoke execute on function public.submit_assessment(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.submit_assessment(uuid, jsonb, jsonb) to service_role;

-- Table rights. Supabase gives every role full rights on new tables by
-- default and relies on row-level security alone. We also take the rights
-- away, so a missing policy later can never expose a table by accident:
-- the public roles get nothing (logins in step 3 grant back what each role
-- needs), and the server role starts from nothing and gets only what it uses.
revoke all on public.sections, public.domains, public.question_sets, public.questions,
  public.narrative_libraries, public.narratives,
  public.clients, public.assignments, public.answers, public.domain_scores
  from anon, authenticated, service_role;

-- What the server may do. Content is read-only to it (content changes arrive
-- as migrations). It writes answers and scores only through
-- submit_assessment, and deletes nothing: answers and scores are kept forever.
grant select on public.sections, public.domains, public.question_sets, public.questions,
  public.narrative_libraries, public.narratives to service_role;
grant select, insert on public.clients, public.assignments to service_role;
grant select on public.answers, public.domain_scores to service_role;

-- The fake client set, for building and demos. Invented people.
insert into public.clients (display_name) values
  ('Avery Fairbrook (fake)'),
  ('Jordan Ashcombe (fake)'),
  ('Rowan Ellery (fake)');

-- One pre-program assessment each, on question set version 1.
insert into public.assignments (subject_client_id, respondent_client_id, question_set_id, kind)
select c.id, c.id, s.id, 'pre'
from public.clients c
cross join public.question_sets s
where s.name = 'Summit assessment' and s.version = 1;
