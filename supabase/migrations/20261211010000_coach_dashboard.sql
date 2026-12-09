-- The coach and therapist dashboard (Mike, 8 Dec 2026).
--
-- 1. Coaches and therapists see their own clients' full results and can
--    release (and withdraw) those clients' reports, as an Admin can. This
--    replaces the earlier rule that an Admin opens report sections to each
--    coach one by one (none by default), so the opened-sections table goes.
--    Coaches still see only the clients assigned to them.
-- 2. Notes on a client: every note has a subject; Admins and the client's
--    coaches read and write them. A note is never changed or deleted, so the
--    record of who wrote what, and when, stays whole.
-- 3. Team messages: a conversation about a client (everyone who works with
--    that client, plus every Admin, can read and write it; Mike confirmed on
--    8 Dec 2026 that Admins may read coaches' conversations about clients),
--    or a private conversation between two team members (only those two).
--    Messages are never changed or deleted either.
-- 4. Read-only summaries for the dashboard: who works with a client, the
--    team directory, a team member's recent activity and their totals.
--
-- Clients see none of this. Everything is written only through the
-- functions below, which check the caller (signed in, two-factor passed);
-- the tables themselves grant reading only.

-- ---------------------------------------------------------------- 1. full results

create or replace function public.can_see_result(p_assignment_id uuid, p_domain_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  -- p_domain_id is no longer needed (every section is visible); kept so the
  -- existing rules that pass it stay unchanged.
  select public.is_admin() or exists (
    select 1 from public.assignments a
    where a.id = p_assignment_id and public.coach_has_client(a.subject_client_id)
  );
$$;

drop function public.coach_has_section(uuid, text);
drop table public.coach_sections;

-- True if the caller may release, withdraw or read the released copy of
-- this client's reports: an Admin, or a coach of the client.
create function public.can_release_for(p_client_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.is_admin() or public.coach_has_client(p_client_id), false);
$$;

-- As before (build step 6), except that a coach of the client may release too.
create or replace function public.release_report(p_assignment_id uuid, p_pdf_base64 text, p_snapshot jsonb, p_template_version text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.assignments;
  pdf_bytes bytea;
  released uuid;
begin
  select * into a from public.assignments where id = p_assignment_id for update;
  if not found or not public.can_release_for(a.subject_client_id) then
    raise exception 'Only an Admin or the client''s coach can release this report.';
  end if;
  if a.completed_at is null then
    raise exception 'This assessment has not been submitted yet.';
  end if;
  if exists (select 1 from public.report_releases r where r.assignment_id = a.id and r.withdrawn_at is null) then
    raise exception 'This report has already been released.';
  end if;
  if coalesce(p_snapshot ->> 'complete', '') <> 'true' then
    raise exception 'Only a complete report (every section) can be released.';
  end if;
  if coalesce(btrim(p_template_version), '') = '' then
    raise exception 'The report template version is missing.';
  end if;

  -- Every stored score appears in the report once, with the same score and
  -- score range, and the report shows no other scores.
  if exists (
    select 1
    from (
      select s.domain_id, s.display_score, s.score_range
      from public.domain_scores s
      where s.assignment_id = a.id and s.formula_version = p_snapshot ->> 'formulaVersion'
    ) stored
    full join (
      select d ->> 'id' as domain_id, (d ->> 'displayScore')::numeric as display_score, (d ->> 'range')::smallint as score_range
      from jsonb_array_elements(p_snapshot -> 'sections') as sec,
           jsonb_array_elements(sec -> 'domains') as d
    ) shown on shown.domain_id = stored.domain_id
    where stored.domain_id is null or shown.domain_id is null
       or shown.display_score is distinct from stored.display_score
       or shown.score_range is distinct from stored.score_range
  ) or not exists (
    select 1 from public.domain_scores s where s.assignment_id = a.id and s.formula_version = p_snapshot ->> 'formulaVersion'
  ) or (
    select count(*) from jsonb_array_elements(p_snapshot -> 'sections') as sec, jsonb_array_elements(sec -> 'domains') as d
  ) <> (
    select count(distinct d ->> 'id') from jsonb_array_elements(p_snapshot -> 'sections') as sec, jsonb_array_elements(sec -> 'domains') as d
  ) then
    raise exception 'The report''s scores do not match the stored scores.';
  end if;

  pdf_bytes := decode(p_pdf_base64, 'base64');
  if substring(pdf_bytes from 1 for 5) <> '\x255044462d'::bytea then
    raise exception 'The report file is not a PDF.';
  end if;

  insert into public.report_releases
    (assignment_id, client_id, kind, pdf, pdf_sha256, snapshot, formula_version, library_version, template_version, released_by)
  values
    (a.id, a.subject_client_id, a.kind, pdf_bytes, encode(sha256(pdf_bytes), 'hex'), p_snapshot,
     p_snapshot ->> 'formulaVersion', coalesce(p_snapshot ->> 'libraryVersion', ''), btrim(p_template_version), auth.uid())
  returning id into released;
  return released;
end;
$$;

create or replace function public.withdraw_report(p_release_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  client uuid;
begin
  select r.client_id into client from public.report_releases r where r.id = p_release_id and r.withdrawn_at is null;
  if client is null or not public.can_release_for(client) then
    raise exception 'No such released report.';
  end if;
  update public.report_releases set withdrawn_at = now(), withdrawn_by = auth.uid()
  where id = p_release_id and withdrawn_at is null;
end;
$$;

-- The released PDF: for an Admin, a coach of the client, or the client it
-- belongs to while it is not withdrawn.
create or replace function public.released_report_pdf(p_release_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select encode(r.pdf, 'base64')
  from public.report_releases r
  where r.id = p_release_id
    and (public.can_release_for(r.client_id) or (r.withdrawn_at is null and r.client_id = public.my_client_id()));
$$;

-- Whether a client has a login (so a released report reaches someone), for
-- the team members who may see the client.
create function public.client_has_login(p_client_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.can_release_for(p_client_id)
    and exists (select 1 from public.app_users u where u.client_id = p_client_id and u.role = 'client');
$$;

-- ---------------------------------------------------------------- team directory

-- Everyone on the team (Admins and coaches / therapists with access), for
-- team members: names on notes and messages, and whom to write to.
create function public.team_directory()
returns table (user_id uuid, display_name text, role text)
language sql
stable
security definer
set search_path = ''
as $$
  select u.user_id, u.display_name, u.role
  from public.app_users u
  where u.role in ('admin', 'coach') and public.my_role() in ('admin', 'coach')
  order by u.display_name;
$$;

-- The coaches and therapists working with one client, with when each started.
create function public.client_team(p_client_id uuid)
returns table (user_id uuid, display_name text, assigned_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select u.user_id, u.display_name, cc.assigned_at
  from public.coach_clients cc
  join public.app_users u on u.user_id = cc.coach_user_id
  where cc.client_id = p_client_id and public.can_release_for(p_client_id)
  order by cc.assigned_at, u.display_name;
$$;

-- ---------------------------------------------------------------- 2. notes

create table public.client_notes (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id),
  author_user_id uuid references auth.users (id) on delete set null,
  -- Kept with the note, so it still says who wrote it if the login goes.
  author_name text not null,
  author_role text not null check (author_role in ('admin', 'coach')),
  subject text not null check (char_length(btrim(subject)) between 1 and 200),
  body text not null check (char_length(btrim(body)) between 1 and 20000),
  created_at timestamptz not null default now()
);

create index client_notes_client_idx on public.client_notes (client_id, created_at desc);
create index client_notes_author_idx on public.client_notes (author_user_id, created_at desc);

-- Notes and messages are a record: never changed or deleted.
create function public.keep_team_record()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Notes and messages cannot be changed or deleted.';
end;
$$;

create trigger client_notes_keep
before update or delete on public.client_notes
for each row execute function public.keep_team_record();

create function public.add_client_note(p_client_id uuid, p_subject text, p_body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.app_users;
  added uuid;
begin
  if not public.can_release_for(p_client_id) then
    raise exception 'No such client.';
  end if;
  select * into me from public.app_users where user_id = auth.uid();
  insert into public.client_notes (client_id, author_user_id, author_name, author_role, subject, body)
  values (p_client_id, me.user_id, me.display_name, me.role, btrim(p_subject), btrim(p_body))
  returning id into added;
  return added;
end;
$$;

alter table public.client_notes enable row level security;
create policy "team reads notes on allowed clients" on public.client_notes for select to authenticated
  using (public.can_release_for(client_id));

-- ---------------------------------------------------------------- 3. messages

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  -- About one client: open to every Admin and the client's coaches.
  client_id uuid unique references public.clients (id),
  -- Or between two team members (the smaller id first): open to those two.
  member_a uuid,
  member_b uuid,
  created_at timestamptz not null default now(),
  check (
    (client_id is not null and member_a is null and member_b is null)
    or (client_id is null and member_a is not null and member_b is not null and member_a < member_b)
  ),
  unique (member_a, member_b)
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id),
  author_user_id uuid references auth.users (id) on delete set null,
  author_name text not null,
  author_role text not null check (author_role in ('admin', 'coach')),
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  created_at timestamptz not null default now()
);

create index messages_conversation_idx on public.messages (conversation_id, created_at);
create index messages_author_idx on public.messages (author_user_id, created_at desc);

create trigger messages_keep
before update or delete on public.messages
for each row execute function public.keep_team_record();

-- When each person last read each conversation (for "unread").
create table public.conversation_reads (
  conversation_id uuid not null references public.conversations (id),
  user_id uuid not null references auth.users (id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create function public.can_see_conversation(p_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.conversations c
    where c.id = p_conversation_id
      and public.my_role() in ('admin', 'coach')
      and (
        (c.client_id is not null and public.can_release_for(c.client_id))
        or auth.uid() in (c.member_a, c.member_b)
      )
  );
$$;

-- Writes a message: about a client (p_client_id), or to one team member
-- (p_to_user_id). Starts the conversation if it is the first message.
-- Returns the conversation.
create function public.send_message(p_client_id uuid, p_to_user_id uuid, p_body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.app_users;
  conv uuid;
  a uuid;
  b uuid;
begin
  select * into me from public.app_users where user_id = auth.uid();
  if coalesce(public.my_role(), '') not in ('admin', 'coach') then
    raise exception 'Only the team can write messages.';
  end if;
  if (p_client_id is null) = (p_to_user_id is null) then
    raise exception 'A message is either about a client or to one team member.';
  end if;

  if p_client_id is not null then
    if not public.can_release_for(p_client_id) then
      raise exception 'No such client.';
    end if;
    insert into public.conversations (client_id) values (p_client_id)
    on conflict (client_id) do nothing;
    select id into conv from public.conversations where client_id = p_client_id;
  else
    if p_to_user_id = me.user_id then
      raise exception 'Choose someone else to write to.';
    end if;
    if not exists (select 1 from public.app_users u where u.user_id = p_to_user_id and u.role in ('admin', 'coach')) then
      raise exception 'No such team member.';
    end if;
    a := least(me.user_id, p_to_user_id);
    b := greatest(me.user_id, p_to_user_id);
    insert into public.conversations (member_a, member_b) values (a, b)
    on conflict (member_a, member_b) do nothing;
    select id into conv from public.conversations where member_a = a and member_b = b;
  end if;

  insert into public.messages (conversation_id, author_user_id, author_name, author_role, body)
  values (conv, me.user_id, me.display_name, me.role, btrim(p_body));
  insert into public.conversation_reads (conversation_id, user_id, read_at) values (conv, me.user_id, now())
  on conflict (conversation_id, user_id) do update set read_at = excluded.read_at;
  return conv;
end;
$$;

create function public.mark_conversation_read(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.can_see_conversation(p_conversation_id) then
    raise exception 'No such conversation.';
  end if;
  insert into public.conversation_reads (conversation_id, user_id, read_at) values (p_conversation_id, auth.uid(), now())
  on conflict (conversation_id, user_id) do update set read_at = excluded.read_at;
end;
$$;

alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.conversation_reads enable row level security;

create policy "team reads allowed conversations" on public.conversations for select to authenticated
  using (public.can_see_conversation(id));
create policy "team reads allowed messages" on public.messages for select to authenticated
  using (public.can_see_conversation(conversation_id));
create policy "each person reads their own read marks" on public.conversation_reads for select to authenticated
  using (user_id = auth.uid() and public.my_role() in ('admin', 'coach'));

-- ---------------------------------------------------------------- 4. dashboard summaries

-- Whether the caller may see this team member's dashboard: their own (a
-- coach), or anyone's (an Admin).
create function public.can_see_dashboard(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.is_admin() or (public.my_role() = 'coach' and p_user_id = auth.uid()), false);
$$;

-- A team member's recent work, newest first: notes they wrote, messages to
-- them or about their clients, reports they released, reminders they sent,
-- and their clients' submissions. A private conversation between two
-- other people never appears.
create function public.team_activity(p_user_id uuid, p_limit integer default 30)
returns table (kind text, at timestamptz, client_id uuid, client_name text, actor_name text, detail text)
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    select cc.client_id from public.coach_clients cc where cc.coach_user_id = p_user_id
  )
  select * from (
    select 'note'::text, n.created_at, n.client_id, c.display_name, n.author_name, n.subject
    from public.client_notes n join public.clients c on c.id = n.client_id
    where n.author_user_id = p_user_id
    union all
    select 'message', m.created_at, k.client_id, c.display_name, m.author_name, null
    from public.messages m
    join public.conversations k on k.id = m.conversation_id
    left join public.clients c on c.id = k.client_id
    where m.author_user_id is distinct from p_user_id
      and (k.client_id in (select client_id from mine)
           or (p_user_id = auth.uid() and p_user_id in (k.member_a, k.member_b)))
    union all
    select 'release', r.released_at, r.client_id, c.display_name, null, r.kind
    from public.report_releases r join public.clients c on c.id = r.client_id
    where r.released_by = p_user_id
    union all
    select 'reminder', e.created_at, a.subject_client_id, e.client_name, null, e.assessment_kind
    from public.email_outbox e join public.assignments a on a.id = e.assignment_id
    where e.kind = 'reminder' and e.caused_by = p_user_id
    union all
    select 'submitted', a.completed_at, a.subject_client_id, c.display_name, null, a.kind
    from public.assignments a join public.clients c on c.id = a.subject_client_id
    where a.completed_at is not null and a.subject_client_id in (select client_id from mine)
  ) x (kind, at, client_id, client_name, actor_name, detail)
  where public.can_see_dashboard(p_user_id)
  order by at desc
  limit least(greatest(coalesce(p_limit, 30), 1), 200);
$$;

-- A team member's totals since they joined.
create function public.team_member_totals(p_user_id uuid)
returns table (clients integer, reports_released integer, notes integer, messages integer, since timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select count(*)::integer from public.coach_clients where coach_user_id = p_user_id),
    (select count(*)::integer from public.report_releases where released_by = p_user_id),
    (select count(*)::integer from public.client_notes where author_user_id = p_user_id),
    (select count(*)::integer from public.messages where author_user_id = p_user_id),
    (select u.created_at from public.app_users u where u.user_id = p_user_id)
  where public.can_see_dashboard(p_user_id);
$$;

-- ---------------------------------------------------------------- a client made by mistake

-- An empty client profile can still be deleted (Mike, 3 Dec 2026), but not
-- once the team has written about it: notes and messages are kept.
create or replace function public.delete_empty_client(p_client_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  login_ids uuid[];
begin
  if not public.is_admin() then
    raise exception 'Only an Admin can delete a client.';
  end if;
  perform 1 from public.clients where id = p_client_id for update;
  if not found then
    raise exception 'There is no such client.';
  end if;
  if exists (
    select 1 from public.answers an
    join public.assignments a on a.id = an.assignment_id
    where p_client_id in (a.subject_client_id, a.respondent_client_id)
  ) or exists (
    select 1 from public.assignments
    where p_client_id in (subject_client_id, respondent_client_id) and completed_at is not null
  ) or exists (select 1 from public.report_releases where client_id = p_client_id) then
    raise exception 'This client has answers or reports, so the profile is kept. You can remove their login''s access instead.';
  end if;
  if exists (select 1 from public.client_notes where client_id = p_client_id)
     or exists (select 1 from public.conversations where client_id = p_client_id) then
    raise exception 'The team has written notes or messages about this client, so the profile is kept.';
  end if;

  select coalesce(array_agg(user_id), '{}') into login_ids from (
    select user_id from public.app_users where client_id = p_client_id
    union
    select user_id from public.removed_access where client_id = p_client_id
  ) l;

  delete from public.email_outbox
  where assignment_id in (select id from public.assignments where p_client_id in (subject_client_id, respondent_client_id));
  delete from public.assignments where p_client_id in (subject_client_id, respondent_client_id);
  delete from public.cohort_members where client_id = p_client_id;
  delete from public.coach_clients where client_id = p_client_id;
  delete from public.account_invites where client_id = p_client_id;
  delete from public.removed_access where user_id = any (login_ids);
  delete from public.app_users where user_id = any (login_ids);
  delete from auth.users where id = any (login_ids);
  delete from public.clients where id = p_client_id;
end;
$$;

-- ---------------------------------------------------------------- rights

revoke all on public.client_notes, public.conversations, public.messages, public.conversation_reads
  from anon, authenticated, service_role;
grant select on public.client_notes, public.conversations, public.messages, public.conversation_reads to authenticated;

revoke execute on function
  public.can_release_for(uuid), public.client_has_login(uuid), public.team_directory(), public.client_team(uuid),
  public.add_client_note(uuid, text, text), public.can_see_conversation(uuid), public.send_message(uuid, uuid, text),
  public.mark_conversation_read(uuid), public.can_see_dashboard(uuid), public.team_activity(uuid, integer),
  public.team_member_totals(uuid), public.keep_team_record()
  from public, anon, authenticated, service_role;
grant execute on function
  public.can_release_for(uuid), public.client_has_login(uuid), public.team_directory(), public.client_team(uuid),
  public.add_client_note(uuid, text, text), public.can_see_conversation(uuid), public.send_message(uuid, uuid, text),
  public.mark_conversation_read(uuid), public.can_see_dashboard(uuid), public.team_activity(uuid, integer),
  public.team_member_totals(uuid)
  to authenticated;
