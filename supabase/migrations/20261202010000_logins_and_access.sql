-- Logins and access rules (build step 3).
--
-- Three access levels, enforced here in the database rather than only on
-- screen, so a hand-crafted request gets nothing it should not:
--   Admin             everything (Mike, Justin, Sharon)
--   Coach / therapist only the clients an Admin assigns them, and for each
--                     client only the report sections an Admin opens to them
--                     (none by default)
--   Client            only their own assessments; reports reach clients only
--                     once a team member releases them (build step 6), so for
--                     now clients see no scores or narratives at all
--
-- Logins themselves live in Supabase Auth (auth.users). public.app_users
-- records each login's access level. A login with no app_users row sees
-- nothing at all.
--
-- Two-factor login: Admins and coaches must have passed the second step
-- (Supabase records this as "aal2" in the login's token) or every rule below
-- treats them as having no access. A client who has switched two-factor on
-- must use it too.

-- Each login's access level. role = 'client' always comes with the client
-- record it belongs to, and no one else has one.
create table public.app_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('admin', 'coach', 'client')),
  display_name text not null check (btrim(display_name) <> ''),
  client_id uuid unique references public.clients (id),
  created_at timestamptz not null default now(),
  check ((role = 'client') = (client_id is not null))
);

-- Logins an Admin has prepared but not yet created. When the login is created
-- in Supabase Auth with the same email address, a trigger (below) turns the
-- invite into an app_users row and removes the invite. This is also how the
-- first Admin gets in: Mike's invite is seeded at the bottom of this file.
create table public.account_invites (
  email text primary key check (email = lower(btrim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role text not null check (role in ('admin', 'coach', 'client')),
  display_name text not null check (btrim(display_name) <> ''),
  client_id uuid unique references public.clients (id),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check ((role = 'client') = (client_id is not null))
);

-- Which clients each coach or therapist works with.
create table public.coach_clients (
  coach_user_id uuid not null references public.app_users (user_id) on delete cascade,
  client_id uuid not null references public.clients (id),
  assigned_by uuid references auth.users (id) on delete set null,
  assigned_at timestamptz not null default now(),
  primary key (coach_user_id, client_id)
);

create index coach_clients_client_idx on public.coach_clients (client_id);

-- Which of the four report sections an Admin has opened to a coach for one
-- client. No rows means nothing is open, so nothing is shared by accident.
-- Removing the coach from the client removes these too.
create table public.coach_sections (
  coach_user_id uuid not null,
  client_id uuid not null,
  section_id text not null references public.sections (id),
  opened_by uuid references auth.users (id) on delete set null,
  opened_at timestamptz not null default now(),
  primary key (coach_user_id, client_id, section_id),
  foreign key (coach_user_id, client_id) references public.coach_clients (coach_user_id, client_id) on delete cascade
);

-- Only coaches can be given clients.
create function public.check_coach_client()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from public.app_users u where u.user_id = new.coach_user_id and u.role = 'coach') then
    raise exception 'Only a coach or therapist can be assigned clients.';
  end if;
  return new;
end;
$$;

create trigger coach_clients_check
before insert or update on public.coach_clients
for each row execute function public.check_coach_client();

-- A new login picks up its prepared invite, if there is one.
create function public.claim_account_invite()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  i public.account_invites;
begin
  select * into i from public.account_invites where email = lower(btrim(new.email));
  if found then
    insert into public.app_users (user_id, role, display_name, client_id)
    values (new.id, i.role, i.display_name, i.client_id);
    delete from public.account_invites where email = i.email;
  end if;
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.claim_account_invite();

-- Who is asking. These run with the owner's rights (security definer) so the
-- rules below can look up app_users without being blocked by app_users' own
-- rules. Each returns nothing useful unless the caller is signed in with the
-- level of login their role requires.

-- The caller's access level, or null if they have none in this session.
create function public.my_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    -- The team must have passed two-factor login in this session.
    when u.role in ('admin', 'coach') and coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' then null
    -- A client who switched two-factor on must have used it.
    when u.role = 'client' and coalesce(auth.jwt() ->> 'aal', '') <> 'aal2'
      and exists (select 1 from auth.mfa_factors f where f.user_id = u.user_id and f.status::text = 'verified') then null
    else u.role
  end
  from public.app_users u
  where u.user_id = auth.uid();
$$;

create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.my_role() = 'admin', false);
$$;

-- The caller's own client record, if they are a client.
create function public.my_client_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select u.client_id from public.app_users u
  where u.user_id = auth.uid() and public.my_role() = 'client';
$$;

-- True if the caller is a coach assigned to this client.
create function public.coach_has_client(p_client_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.my_role() = 'coach' and exists (
    select 1 from public.coach_clients c
    where c.coach_user_id = auth.uid() and c.client_id = p_client_id
  );
$$;

-- True if the caller is a coach and this report section is open to them for this client.
create function public.coach_has_section(p_client_id uuid, p_section_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.my_role() = 'coach' and exists (
    select 1 from public.coach_sections s
    where s.coach_user_id = auth.uid() and s.client_id = p_client_id and s.section_id = p_section_id
  );
$$;

-- True if the caller may see a stored answer or score for this assessment and domain.
create function public.can_see_result(p_assignment_id uuid, p_domain_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin() or exists (
    select 1
    from public.assignments a
    join public.domains d on d.id = p_domain_id
    where a.id = p_assignment_id and public.coach_has_section(a.subject_client_id, d.section_id)
  );
$$;

-- The rules, table by table. Row-level security is already on for the older
-- tables; turn it on for the new ones.
alter table public.app_users enable row level security;
alter table public.account_invites enable row level security;
alter table public.coach_clients enable row level security;
alter table public.coach_sections enable row level security;

-- Assessment content: questions are visible to anyone with an access level
-- (a client needs them to take the survey). Narratives are for the team only;
-- clients receive report text in their released report (build step 6).
create policy "signed-in users read sections" on public.sections for select to authenticated using (public.my_role() is not null);
create policy "signed-in users read domains" on public.domains for select to authenticated using (public.my_role() is not null);
create policy "signed-in users read question sets" on public.question_sets for select to authenticated using (public.my_role() is not null);
create policy "signed-in users read questions" on public.questions for select to authenticated using (public.my_role() is not null);
create policy "team reads narrative libraries" on public.narrative_libraries for select to authenticated using (public.my_role() in ('admin', 'coach'));
create policy "team reads narratives" on public.narratives for select to authenticated using (public.my_role() in ('admin', 'coach'));

-- Clients.
create policy "see allowed clients" on public.clients for select to authenticated
  using (public.is_admin() or public.coach_has_client(id) or id = public.my_client_id());
create policy "admins add clients" on public.clients for insert to authenticated with check (public.is_admin());

-- Assessments. A client sees the ones they answer; a coach sees the ones
-- about their clients (whether started or finished, not the results).
create policy "see allowed assessments" on public.assignments for select to authenticated
  using (public.is_admin() or public.coach_has_client(subject_client_id) or respondent_client_id = public.my_client_id());
create policy "admins start assessments" on public.assignments for insert to authenticated with check (public.is_admin());

-- Answers and scores: Admins, and coaches for the sections opened to them.
-- Written only through submit_assessment.
create policy "see allowed answers" on public.answers for select to authenticated
  using (public.can_see_result(assignment_id, (select q.domain_id from public.questions q where q.id = question_id)));
create policy "see allowed scores" on public.domain_scores for select to authenticated
  using (public.can_see_result(assignment_id, domain_id));

-- Access levels: everyone can see their own; Admins see all. Changed only by
-- the invite trigger (and later by team management, build step 10).
create policy "see own or all access levels" on public.app_users for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

create policy "admins manage invites" on public.account_invites for all to authenticated
  using (public.is_admin()) with check (public.is_admin() and created_by = auth.uid());

create policy "see coach assignments" on public.coach_clients for select to authenticated
  using (public.is_admin() or (coach_user_id = auth.uid() and public.my_role() = 'coach'));
create policy "admins assign coaches" on public.coach_clients for insert to authenticated
  with check (public.is_admin() and assigned_by = auth.uid());
create policy "admins unassign coaches" on public.coach_clients for delete to authenticated using (public.is_admin());

create policy "see opened sections" on public.coach_sections for select to authenticated
  using (public.is_admin() or (coach_user_id = auth.uid() and public.my_role() = 'coach'));
create policy "admins open sections" on public.coach_sections for insert to authenticated
  with check (public.is_admin() and opened_by = auth.uid());
create policy "admins close sections" on public.coach_sections for delete to authenticated using (public.is_admin());

-- Table rights. Rights and rules work together: a right says what kind of
-- thing a role may ever do to a table; a rule says which rows. Signed-in
-- users get the rights the rules above need, and nothing else. Signed-out
-- visitors (anon) get nothing.
revoke all on public.app_users, public.account_invites, public.coach_clients, public.coach_sections
  from anon, authenticated, service_role;

grant select on public.sections, public.domains, public.question_sets, public.questions,
  public.narrative_libraries, public.narratives,
  public.clients, public.assignments, public.answers, public.domain_scores,
  public.app_users, public.coach_clients, public.coach_sections
  to authenticated;
grant insert on public.clients, public.assignments to authenticated;
grant select, insert, delete on public.account_invites to authenticated;
grant insert, delete on public.coach_clients, public.coach_sections to authenticated;

-- The server's secret key (service_role) no longer reads or writes any table:
-- every read and write now runs as the signed-in person, under the rules
-- above. The app keeps the secret key only to create logins.
revoke all on public.sections, public.domains, public.question_sets, public.questions,
  public.narrative_libraries, public.narratives,
  public.clients, public.assignments, public.answers, public.domain_scores
  from service_role;

-- The helper functions are for the rules above. Signed-out visitors cannot
-- run them; for signed-in users they reveal only the caller's own access.
revoke execute on function public.my_role(), public.is_admin(), public.my_client_id(),
  public.coach_has_client(uuid), public.coach_has_section(uuid, text), public.can_see_result(uuid, text)
  from public, anon;
grant execute on function public.my_role(), public.is_admin(), public.my_client_id(),
  public.coach_has_client(uuid), public.coach_has_section(uuid, text), public.can_see_result(uuid, text)
  to authenticated;
revoke execute on function public.claim_account_invite(), public.check_coach_client() from public, anon, authenticated;

-- Submitting, now done by the client themselves. Same steps as before, plus:
--  - only the client who answers this assessment may submit it;
--  - each score's display value and score range are checked against its raw
--    sum, so a hand-crafted request cannot store a wrong range (and so a
--    wrong narrative). The arithmetic mirrors src/lib/scoring/ in whole
--    numbers: score = 25 × (sum − count) ÷ count.
create or replace function public.submit_assessment(p_assignment_id uuid, p_answers jsonb, p_scores jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.assignments;
begin
  select * into a from public.assignments where id = p_assignment_id for update;
  if not found or public.my_role() is distinct from 'client' or a.respondent_client_id is distinct from public.my_client_id() then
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

  -- Display value (nearest tenth, halves up) and score range, from the exact score.
  if exists (
    select 1 from public.domain_scores s
    where s.assignment_id = p_assignment_id
      and (
        s.formula_version <> 'rescaled-v1'
        or s.display_score <> ((500 * (s.raw_sum - s.question_count) + s.question_count) / (2 * s.question_count))::numeric / 10
        or s.score_range <> 1
          + (case when 25 * (s.raw_sum - s.question_count) > 20 * s.question_count then 1 else 0 end)
          + (case when 25 * (s.raw_sum - s.question_count) > 40 * s.question_count then 1 else 0 end)
          + (case when 25 * (s.raw_sum - s.question_count) > 60 * s.question_count then 1 else 0 end)
          + (case when 25 * (s.raw_sum - s.question_count) > 80 * s.question_count then 1 else 0 end)
      )
  ) then
    raise exception 'The scores do not match the answers.';
  end if;

  update public.assignments set completed_at = now() where id = p_assignment_id;
end;
$$;

revoke execute on function public.submit_assessment(uuid, jsonb, jsonb) from public, anon, service_role;
grant execute on function public.submit_assessment(uuid, jsonb, jsonb) to authenticated;

-- The first Admin. Mike's login, once created in Supabase Auth with this
-- address, becomes an Admin. Further logins are created from the app.
insert into public.account_invites (email, role, display_name)
values ('mike@pinnaclepsychedelicleaders.com', 'admin', 'Mike Ljubsa');

-- If that login was created before this change arrived, claim it now.
insert into public.app_users (user_id, role, display_name, client_id)
select u.id, i.role, i.display_name, i.client_id
from auth.users u
join public.account_invites i on i.email = lower(btrim(u.email));
delete from public.account_invites i
where exists (select 1 from public.app_users a join auth.users u on u.id = a.user_id where lower(btrim(u.email)) = i.email);
