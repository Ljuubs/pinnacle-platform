-- Cohorts, campaigns, progress tracking and autosave (build step 5).
--
--   Cohort         a named, dated Summit group of clients
--   Campaign       sends one assessment (pre- or post-program) to a cohort,
--                  on one locked question set version
--   Assessment     (public.assignments) one client's copy of a campaign
--
-- Rules the database enforces:
--  - Starting a campaign locks its question set, so the questions a cohort
--    answers can never change afterwards (the question rewrite becomes a new
--    version, for new cohorts).
--  - A cohort's pre- and post-program campaigns use the same question set.
--  - One pre- and one post-program campaign per cohort; each client receives
--    a campaign once, and only if they belong to its cohort.
--  - A client saves answers as they go (autosave) and can see their own
--    saved answers only while the assessment is still open.
--
-- Who sees what (row-level security):
--  - Admins: everything.
--  - Coaches and therapists: the cohorts and campaigns their assigned clients
--    belong to, only those clients' memberships, and how far each of those
--    clients has got (number answered), never the answers themselves unless a
--    section is open to them (unchanged from step 3).
--  - Clients: the campaigns they have received (for the due date), and their
--    own answers while the assessment is open. Not cohorts or other members.

create table public.cohorts (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (btrim(name) <> ''),
  starts_on date not null,
  ends_on date,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check (ends_on is null or ends_on >= starts_on)
);

-- Which clients belong to which cohort. A client can belong to more than one
-- (for example, returning for a later Summit).
create table public.cohort_members (
  cohort_id uuid not null references public.cohorts (id),
  client_id uuid not null references public.clients (id),
  added_by uuid references auth.users (id) on delete set null,
  added_at timestamptz not null default now(),
  primary key (cohort_id, client_id)
);

create index cohort_members_client_idx on public.cohort_members (client_id);

create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  cohort_id uuid not null references public.cohorts (id),
  kind text not null check (kind in ('pre', 'post')),
  question_set_id uuid not null references public.question_sets (id),
  -- Shown to clients and the team; nothing happens automatically on this date.
  due_on date,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (cohort_id, kind)
);

-- Assessments sent by a campaign point to it. Older assessments (the three
-- seeded in step 2) have none.
alter table public.assignments add column campaign_id uuid references public.campaigns (id);
create unique index assignments_campaign_once
  on public.assignments (campaign_id, subject_client_id, respondent_client_id)
  where campaign_id is not null;

-- Starting a campaign: same question set as the cohort's other campaign, and
-- lock it. Runs with the owner's rights so it can set the lock, which no
-- login may do directly.
create function public.prepare_campaign()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.campaigns c
    where c.cohort_id = new.cohort_id and c.id <> new.id and c.question_set_id <> new.question_set_id
  ) then
    raise exception 'A cohort''s pre- and post-program assessments must use the same question set.';
  end if;
  update public.question_sets set locked_at = now() where id = new.question_set_id and locked_at is null;
  return new;
end;
$$;

create trigger campaigns_prepare
before insert on public.campaigns
for each row execute function public.prepare_campaign();

-- Once started, a campaign keeps its cohort, kind and question set; only the
-- due date may change. It cannot be deleted (assessments point to it).
create function public.prevent_campaign_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'A campaign cannot be deleted.';
  end if;
  if new.cohort_id <> old.cohort_id or new.kind <> old.kind or new.question_set_id <> old.question_set_id then
    raise exception 'A campaign keeps its cohort, kind and question set; only the due date can change.';
  end if;
  return new;
end;
$$;

create trigger campaigns_keep
before update or delete on public.campaigns
for each row execute function public.prevent_campaign_changes();

-- An assessment sent by a campaign matches it: same kind and question set,
-- and only to a member of the campaign's cohort.
create function public.check_assignment_campaign()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.campaigns;
begin
  if new.campaign_id is null then
    return new;
  end if;
  select * into c from public.campaigns where id = new.campaign_id;
  if new.kind <> c.kind or new.question_set_id <> c.question_set_id then
    raise exception 'An assessment must match its campaign''s kind and question set.';
  end if;
  if not exists (
    select 1 from public.cohort_members m where m.cohort_id = c.cohort_id and m.client_id = new.subject_client_id
  ) then
    raise exception 'That client is not a member of this campaign''s cohort.';
  end if;
  return new;
end;
$$;

create trigger assignments_campaign_check
before insert on public.assignments
for each row execute function public.check_assignment_campaign();

-- A submitted assessment stays submitted; an open one keeps its client,
-- question set and campaign. (Replaces the step 2 version, adding the campaign.)
create or replace function public.prevent_assignment_changes()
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
     or new.question_set_id <> old.question_set_id
     or new.campaign_id is distinct from old.campaign_id then
    raise exception 'An assessment cannot be moved to another client, question set or campaign.';
  end if;
  return new;
end;
$$;

-- Sends a campaign to every member of its cohort who has not had it yet, and
-- returns how many were sent. Runs as the caller, so only an Admin can do it
-- (the assessments rule allows only Admins to start assessments).
create function public.send_campaign(p_campaign_id uuid)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  sent integer;
begin
  if not public.is_admin() then
    raise exception 'Only an Admin can send a campaign.';
  end if;
  insert into public.assignments (subject_client_id, respondent_client_id, question_set_id, kind, campaign_id)
  select m.client_id, m.client_id, c.question_set_id, c.kind, c.id
  from public.campaigns c
  join public.cohort_members m on m.cohort_id = c.cohort_id
  where c.id = p_campaign_id
    and not exists (
      select 1 from public.assignments a
      where a.campaign_id = c.id and a.subject_client_id = m.client_id and a.respondent_client_id = m.client_id
    );
  get diagnostics sent = row_count;
  return sent;
end;
$$;

-- True if this is an open assessment the caller (a client) answers.
create function public.is_my_open_assessment(p_assignment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.assignments a
    where a.id = p_assignment_id and a.completed_at is null
      and a.respondent_client_id = public.my_client_id()
  );
$$;

-- Autosave: the client saves some answers to their own open assessment.
-- Answers can be changed freely until the assessment is submitted (the
-- answers trigger refuses changes after that, and questions from another set).
create function public.save_answers(p_assignment_id uuid, p_answers jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_my_open_assessment(p_assignment_id) then
    raise exception 'No such open assessment.';
  end if;
  if jsonb_typeof(p_answers) <> 'array' or jsonb_array_length(p_answers) > 500 then
    raise exception 'Answers must be a list.';
  end if;
  insert into public.answers (assignment_id, question_id, answer)
  select p_assignment_id, (x ->> 'question_id')::uuid, (x ->> 'answer')::smallint
  from jsonb_array_elements(p_answers) as x
  on conflict (assignment_id, question_id) do update set answer = excluded.answer, answered_at = now()
  where public.answers.answer is distinct from excluded.answer;
end;
$$;

-- How far each assessment the caller may see has got: how many questions are
-- answered, out of how many, and when an answer was last saved. Counts only,
-- never the answers, so a coach sees progress without seeing results.
create function public.assessment_progress()
returns table (assignment_id uuid, answered integer, total integer, last_saved_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id,
         (select count(*)::integer from public.answers x where x.assignment_id = a.id),
         (select count(*)::integer from public.questions q where q.question_set_id = a.question_set_id),
         (select max(x.answered_at) from public.answers x where x.assignment_id = a.id)
  from public.assignments a
  where public.is_admin()
     or public.coach_has_client(a.subject_client_id)
     or a.respondent_client_id = public.my_client_id();
$$;

-- True if the caller is a coach with at least one client in this cohort.
create function public.coach_has_cohort(p_cohort_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.my_role() = 'coach' and exists (
    select 1 from public.cohort_members m
    join public.coach_clients c on c.client_id = m.client_id
    where m.cohort_id = p_cohort_id and c.coach_user_id = auth.uid()
  );
$$;

-- True if the caller is a client who has received this campaign.
create function public.received_campaign(p_campaign_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.assignments a
    where a.campaign_id = p_campaign_id and a.respondent_client_id = public.my_client_id()
  );
$$;

-- The rules, table by table.
alter table public.cohorts enable row level security;
alter table public.cohort_members enable row level security;
alter table public.campaigns enable row level security;

create policy "see allowed cohorts" on public.cohorts for select to authenticated
  using (public.is_admin() or public.coach_has_cohort(id));
create policy "admins add cohorts" on public.cohorts for insert to authenticated
  with check (public.is_admin() and created_by = auth.uid());
create policy "admins edit cohorts" on public.cohorts for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "see allowed cohort members" on public.cohort_members for select to authenticated
  using (public.is_admin() or public.coach_has_client(client_id));
create policy "admins add cohort members" on public.cohort_members for insert to authenticated
  with check (public.is_admin() and added_by = auth.uid());
create policy "admins remove cohort members" on public.cohort_members for delete to authenticated
  using (public.is_admin());

create policy "see allowed campaigns" on public.campaigns for select to authenticated
  using (public.is_admin() or public.coach_has_cohort(cohort_id) or public.received_campaign(id));
create policy "admins start campaigns" on public.campaigns for insert to authenticated
  with check (public.is_admin() and created_by = auth.uid());
create policy "admins change due dates" on public.campaigns for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- A client reads back their own saved answers while the assessment is open,
-- so the survey can resume where they stopped.
create policy "clients see their open answers" on public.answers for select to authenticated
  using (public.is_my_open_assessment(assignment_id));

-- Table rights (see the step 3 migration for how rights and rules combine).
revoke all on public.cohorts, public.cohort_members, public.campaigns from anon, authenticated, service_role;
grant select, insert on public.cohorts, public.cohort_members, public.campaigns to authenticated;
grant update (name, starts_on, ends_on) on public.cohorts to authenticated;
grant update (due_on) on public.campaigns to authenticated;
grant delete on public.cohort_members to authenticated;

revoke execute on function public.prepare_campaign(), public.prevent_campaign_changes(),
  public.check_assignment_campaign(), public.prevent_assignment_changes()
  from public, anon, authenticated;
revoke execute on function public.send_campaign(uuid), public.is_my_open_assessment(uuid),
  public.save_answers(uuid, jsonb), public.assessment_progress(), public.coach_has_cohort(uuid),
  public.received_campaign(uuid)
  from public, anon, service_role;
grant execute on function public.send_campaign(uuid), public.is_my_open_assessment(uuid),
  public.save_answers(uuid, jsonb), public.assessment_progress(), public.coach_has_cohort(uuid),
  public.received_campaign(uuid)
  to authenticated;

-- A fake cohort holding the three fake clients, for building and demos. No
-- campaign is seeded: starting one locks question set version 1, so that is
-- done deliberately from the app.
insert into public.cohorts (name, starts_on, ends_on)
values ('Summit January 2027 (fake)', '2027-01-18', '2027-01-24');

insert into public.cohort_members (cohort_id, client_id)
select co.id, c.id
from public.cohorts co
cross join public.clients c
where co.name = 'Summit January 2027 (fake)'
  and c.display_name in ('Avery Fairbrook (fake)', 'Jordan Ashcombe (fake)', 'Rowan Ellery (fake)');
