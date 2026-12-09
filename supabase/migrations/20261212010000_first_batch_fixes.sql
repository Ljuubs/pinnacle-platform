-- First batch of fixes after the 9 Dec 2026 audit (Mike agreed the whole
-- batch on 9 Dec 2026). Five parts:
--
--  1. Who is on a client's team: each coach-level team member is labelled
--     a Coach or a Therapist (what they are, set by an Admin with their
--     access level; Mike, 9 Dec 2026), and the rule "this person is on the client's team" has its
--     own plain name, on_client_team. (can_release_for asked the same
--     question but its name only spoke of releasing reports; it stays, for
--     releasing, and now simply asks on_client_team.)
--  2. A client with a login always has an email address in their details
--     (the app changes the login's address with it; see update_client_details).
--  3. Email alerts for new messages (Mike, 9 Dec 2026): the email says only
--     that a message is waiting, never what it says.
--  4. Report PDFs kept as files: a released report's PDF goes into the
--     private "released-reports" storage bucket instead of inside the
--     database. Reports released before this stay where they are.
--  5. Groundwork for note templates (Mike, 9 Dec 2026: templates will come
--     later to shape how certain notes are written; no examples yet).

-- ---------------------------------------------------------------- 1. the client's team

-- Whether a team member at the coach level is a Coach or a Therapist. The
-- access is the same; the label is who they are. Kept by login (not on
-- app_users), so it survives access being removed and given back. A coach
-- level login with no row here is a Coach.
create table public.team_titles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  title text not null check (title in ('coach', 'therapist')),
  set_by uuid references auth.users (id) on delete set null,
  set_at timestamptz not null default now()
);

alter table public.team_titles enable row level security;
create policy "team reads titles" on public.team_titles for select to authenticated
  using (public.my_role() in ('admin', 'coach'));
revoke all on public.team_titles from anon, authenticated, service_role;
grant select on public.team_titles to authenticated;

-- Admins only, for a login at the coach level (never their own).
create function public.set_team_title(p_user_id uuid, p_title text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.check_admin_acting_on(p_user_id);
  if p_title not in ('coach', 'therapist') then
    raise exception 'A team member at this level is a Coach or a Therapist.';
  end if;
  if not exists (select 1 from public.app_users where user_id = p_user_id and role = 'coach') then
    raise exception 'Only a coach or therapist login has this label.';
  end if;
  insert into public.team_titles (user_id, title, set_by) values (p_user_id, p_title, auth.uid())
  on conflict (user_id) do update set title = excluded.title, set_by = excluded.set_by, set_at = now();
end;
$$;

revoke execute on function public.set_team_title(uuid, text) from public, anon, service_role;
grant execute on function public.set_team_title(uuid, text) to authenticated;

-- A team member's label: Admin, Coach or Therapist.
create function public.team_title_of(p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when u.role = 'admin' then 'admin'
    else coalesce((select t.title from public.team_titles t where t.user_id = u.user_id), 'coach')
  end
  from public.app_users u where u.user_id = p_user_id;
$$;
revoke execute on function public.team_title_of(uuid) from public, anon;
grant execute on function public.team_title_of(uuid) to authenticated;

-- True for an Admin, and for a coach or therapist who works with this client.
create function public.on_client_team(p_client_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.is_admin() or public.coach_has_client(p_client_id), false);
$$;

create or replace function public.can_release_for(p_client_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.on_client_team(p_client_id);
$$;

create or replace function public.client_has_login(p_client_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.on_client_team(p_client_id)
    and exists (select 1 from public.app_users u where u.client_id = p_client_id and u.role = 'client');
$$;

drop function public.client_team(uuid);
create function public.client_team(p_client_id uuid)
returns table (user_id uuid, display_name text, assigned_at timestamptz, title text)
language sql
stable
security definer
set search_path = ''
as $$
  select u.user_id, u.display_name, cc.assigned_at, coalesce(t.title, 'coach')
  from public.coach_clients cc
  join public.app_users u on u.user_id = cc.coach_user_id
  left join public.team_titles t on t.user_id = u.user_id
  where cc.client_id = p_client_id and public.on_client_team(p_client_id)
  order by cc.assigned_at, u.display_name;
$$;

-- The team directory gives each person's label too.
drop function public.team_directory();
create function public.team_directory()
returns table (user_id uuid, display_name text, role text, title text)
language sql
stable
security definer
set search_path = ''
as $$
  select u.user_id, u.display_name, u.role, case when u.role = 'admin' then 'admin' else coalesce(t.title, 'coach') end
  from public.app_users u
  left join public.team_titles t on t.user_id = u.user_id
  where u.role in ('admin', 'coach') and public.my_role() in ('admin', 'coach')
  order by u.display_name;
$$;
revoke execute on function public.team_directory() from public, anon, service_role;
grant execute on function public.team_directory() to authenticated;

drop policy "team reads notes on allowed clients" on public.client_notes;
create policy "team reads notes on allowed clients" on public.client_notes for select to authenticated
  using (public.on_client_team(client_id));

create or replace function public.can_see_conversation(p_conversation_id uuid)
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
        (c.client_id is not null and public.on_client_team(c.client_id))
        or auth.uid() in (c.member_a, c.member_b)
      )
  );
$$;

-- ---------------------------------------------------------------- 5. note templates (groundwork)

-- A template shapes how a kind of note is written (for example, headings to
-- fill in). Only the table exists so far: the screens to make and use
-- templates come when Pinnacle has its first examples.
create table public.note_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(btrim(name)) between 1 and 80),
  -- The starting text of a note made from this template.
  outline text not null default '' check (char_length(outline) <= 20000),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  -- A template no longer offered; notes made from it keep their link.
  retired_at timestamptz
);

alter table public.note_templates enable row level security;
create policy "team reads note templates" on public.note_templates for select to authenticated
  using (public.my_role() in ('admin', 'coach'));
create policy "admins add note templates" on public.note_templates for insert to authenticated
  with check (public.is_admin() and created_by = auth.uid());
create policy "admins change note templates" on public.note_templates for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
revoke all on public.note_templates from anon, authenticated, service_role;
grant select, insert on public.note_templates to authenticated;
grant update (name, outline, retired_at) on public.note_templates to authenticated;

-- Which template a note was made from, if any.
alter table public.client_notes add column template_id uuid references public.note_templates (id);

drop function public.add_client_note(uuid, text, text);
create function public.add_client_note(p_client_id uuid, p_subject text, p_body text, p_template_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.app_users;
  added uuid;
begin
  if not public.on_client_team(p_client_id) then
    raise exception 'No such client.';
  end if;
  if p_template_id is not null
     and not exists (select 1 from public.note_templates t where t.id = p_template_id and t.retired_at is null) then
    raise exception 'No such note template.';
  end if;
  select * into me from public.app_users where user_id = auth.uid();
  insert into public.client_notes (client_id, author_user_id, author_name, author_role, subject, body, template_id)
  values (p_client_id, me.user_id, me.display_name, me.role, btrim(p_subject), btrim(p_body), p_template_id)
  returning id into added;
  return added;
end;
$$;

revoke execute on function public.add_client_note(uuid, text, text, uuid) from public, anon, authenticated, service_role;
grant execute on function public.add_client_note(uuid, text, text, uuid) to authenticated;

-- ---------------------------------------------------------------- 2. one email address per client

-- The app changes the login's own address (through Supabase's login
-- service) whenever an Admin changes a client's email, so emails and
-- signing in always use the address shown on the client page. Here the
-- database adds the one rule it can keep: a client with a login always
-- has an email address in their details.
create or replace function public.update_client_details(p_client_id uuid, p_name text, p_email text, p_phone text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
  old_name text;
  old_email text;
  old_phone text;
  by_name text := (select display_name from public.app_users where user_id = auth.uid());
begin
  if not public.is_admin() then
    raise exception 'Only an Admin can change a client''s details.';
  end if;
  if v_name = '' then
    raise exception 'Please give the client''s name.';
  end if;
  if length(v_name) > 200 then
    raise exception 'That name is too long.';
  end if;
  if v_email is not null and (length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    raise exception 'That email address does not look right.';
  end if;
  if v_phone is not null and v_phone !~ '^\+?[0-9][0-9 ().-]{4,29}$' then
    raise exception 'Please give the phone number in digits, starting with + and the country code if outside your own country.';
  end if;

  select display_name into old_name from public.clients where id = p_client_id for update;
  if not found then
    raise exception 'There is no such client.';
  end if;
  select email, phone into old_email, old_phone from public.client_details where client_id = p_client_id;

  if v_email is null and old_email is not null and (
    exists (select 1 from public.app_users where client_id = p_client_id)
    or exists (select 1 from public.removed_access where client_id = p_client_id)
  ) then
    raise exception 'This client has a login, so they need an email address.';
  end if;

  if v_name is distinct from old_name then
    update public.clients set display_name = v_name where id = p_client_id;
    update public.app_users set display_name = v_name where client_id = p_client_id;
    update public.removed_access set display_name = v_name where client_id = p_client_id;
    update public.account_invites set display_name = v_name where client_id = p_client_id;
    insert into public.client_detail_changes (client_id, field, old_value, new_value, changed_by, changed_by_name)
    values (p_client_id, 'name', old_name, v_name, auth.uid(), by_name);
  end if;
  if v_email is distinct from old_email then
    insert into public.client_detail_changes (client_id, field, old_value, new_value, changed_by, changed_by_name)
    values (p_client_id, 'email', old_email, v_email, auth.uid(), by_name);
  end if;
  if v_phone is distinct from old_phone then
    insert into public.client_detail_changes (client_id, field, old_value, new_value, changed_by, changed_by_name)
    values (p_client_id, 'phone', old_phone, v_phone, auth.uid(), by_name);
  end if;

  if v_email is distinct from old_email or v_phone is distinct from old_phone then
    insert into public.client_details (client_id, email, phone, updated_at, updated_by)
    values (p_client_id, v_email, v_phone, now(), auth.uid())
    on conflict (client_id) do update
      set email = excluded.email, phone = excluded.phone, updated_at = excluded.updated_at, updated_by = excluded.updated_by;
  end if;
end;
$$;

-- The login that belongs to a client (active or with access removed), for
-- an Admin changing the client's email.
create function public.client_login(p_client_id uuid)
returns table (user_id uuid, email text)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id, lower(btrim(u.email))
  from auth.users u
  where public.is_admin()
    and u.id in (
      select a.user_id from public.app_users a where a.client_id = p_client_id
      union
      select r.user_id from public.removed_access r where r.client_id = p_client_id
    )
  limit 1;
$$;

-- Whether another login already uses an address (so the app can say so
-- plainly before asking the login service to change it).
create function public.email_has_other_login(p_email text, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin() and exists (
    select 1 from auth.users u where lower(btrim(u.email)) = lower(btrim(p_email)) and u.id <> p_user_id
  );
$$;

revoke execute on function public.client_login(uuid), public.email_has_other_login(text, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.client_login(uuid), public.email_has_other_login(text, uuid) to authenticated;

-- ---------------------------------------------------------------- 3. email alerts for new messages

alter table public.email_templates
  drop constraint email_templates_built_in_check,
  add constraint email_templates_built_in_check check (
    built_in in ('invitation', 'reminder', 'report_ready', 'submitted', 'login_invitation', 'password_reset', 'message')
  );

alter table public.email_outbox
  add column conversation_id uuid references public.conversations (id),
  -- The client an email is about, where there is one, for its button's link.
  add column client_id uuid references public.clients (id);

update public.email_outbox e
set client_id = a.subject_client_id
from public.assignments a
where a.id = e.assignment_id and e.client_id is null;

alter table public.email_outbox
  drop constraint email_outbox_kind_check,
  add constraint email_outbox_kind_check check (kind in ('invitation', 'reminder', 'submitted', 'report_ready', 'custom', 'message')),
  drop constraint email_outbox_custom_check,
  add constraint email_outbox_custom_check check (
    case
      when kind = 'custom' then
        template_name is not null and cohort_id is not null and prepared_subject is not null
        and prepared_text is not null and prepared_html is not null and assignment_id is null
      when kind = 'message' then
        conversation_id is not null and assignment_id is null
      else assignment_id is not null and assessment_kind is not null
    end
  );

-- Queues the email alerts for a new message in a conversation: one to each
-- other person who reads it, unless they already had an unread message
-- there (one alert until they look, not one per message). People whose
-- access was removed get nothing.
create function public.queue_message_alerts(p_conversation_id uuid, p_message_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  conv public.conversations;
  msg public.messages;
begin
  select * into conv from public.conversations where id = p_conversation_id;
  select * into msg from public.messages where id = p_message_id and conversation_id = p_conversation_id;
  if conv.id is null or msg.id is null then
    return;
  end if;

  insert into public.email_outbox (kind, to_user_id, to_email, to_name, client_name, conversation_id, client_id, caused_by)
  select 'message', u.id, lower(btrim(u.email)), au.display_name, coalesce(c.display_name, ''), conv.id, conv.client_id, auth.uid()
  from public.app_users au
  join auth.users u on u.id = au.user_id
  left join public.clients c on c.id = conv.client_id
  where au.role in ('admin', 'coach')
    and au.user_id is distinct from msg.author_user_id
    and coalesce(btrim(u.email), '') <> ''
    and (
      (conv.client_id is not null and (
        au.role = 'admin'
        or exists (select 1 from public.coach_clients cc where cc.client_id = conv.client_id and cc.coach_user_id = au.user_id)
      ))
      or au.user_id in (conv.member_a, conv.member_b)
    )
    -- Nothing unread for them before this message.
    and not exists (
      select 1 from public.messages m
      where m.conversation_id = conv.id
        and m.id <> msg.id
        and m.author_user_id is distinct from au.user_id
        and m.created_at > coalesce(
          (select r.read_at from public.conversation_reads r where r.conversation_id = conv.id and r.user_id = au.user_id),
          '-infinity'::timestamptz
        )
    );
end;
$$;

revoke execute on function public.queue_message_alerts(uuid, uuid) from public, anon, authenticated, service_role;

create or replace function public.send_message(p_client_id uuid, p_to_user_id uuid, p_body text)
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
  added uuid;
begin
  select * into me from public.app_users where user_id = auth.uid();
  if coalesce(public.my_role(), '') not in ('admin', 'coach') then
    raise exception 'Only the team can write messages.';
  end if;
  if (p_client_id is null) = (p_to_user_id is null) then
    raise exception 'A message is either about a client or to one team member.';
  end if;

  if p_client_id is not null then
    if not public.on_client_team(p_client_id) then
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
  values (conv, me.user_id, me.display_name, me.role, btrim(p_body))
  returning id into added;
  perform public.queue_message_alerts(conv, added);
  insert into public.conversation_reads (conversation_id, user_id, read_at) values (conv, me.user_id, now())
  on conflict (conversation_id, user_id) do update set read_at = excluded.read_at;
  return conv;
end;
$$;

-- How many conversations have a message this person has not read, for the
-- count beside Messages in the menu.
create function public.unread_conversations()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from public.conversations c
  where public.can_see_conversation(c.id)
    and exists (
      select 1 from public.messages m
      where m.conversation_id = c.id
        and m.author_user_id is distinct from auth.uid()
        and m.created_at > coalesce(
          (select r.read_at from public.conversation_reads r where r.conversation_id = c.id and r.user_id = auth.uid()),
          '-infinity'::timestamptz
        )
    );
$$;

revoke execute on function public.unread_conversations() from public, anon, authenticated, service_role;
grant execute on function public.unread_conversations() to authenticated;

-- Delivery hands over the client and conversation too, for the button's link.
drop function public.claim_emails(integer);

create function public.claim_emails(p_limit integer default 20)
returns table (id uuid, kind text, to_email text, to_name text, client_name text, assessment_kind text, due_on date,
               prepared_subject text, prepared_text text, prepared_html text, client_id uuid, conversation_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if public.my_role() is null then
    return;
  end if;
  update public.email_outbox e
  set status = 'expired', note = 'Not sent within a day, so not sent late.'
  where e.status = 'pending' and e.created_at < now() - interval '24 hours';

  return query
  update public.email_outbox e
  set claimed_at = now(), attempts = e.attempts + 1
  where e.id in (
    select w.id from public.email_outbox w
    where w.status = 'pending'
      and (w.claimed_at is null or w.claimed_at < now() - interval '5 minutes')
      and (public.is_admin() or w.caused_by = auth.uid())
    order by w.created_at
    limit least(greatest(p_limit, 1), 50)
    for update skip locked
  )
  returning e.id, e.kind, e.to_email, e.to_name, e.client_name, e.assessment_kind, e.due_on,
            e.prepared_subject, e.prepared_text, e.prepared_html,
            coalesce(e.client_id, (select a.subject_client_id from public.assignments a where a.id = e.assignment_id)),
            e.conversation_id;
end;
$$;

revoke execute on function public.claim_emails(integer) from public, anon, service_role;
grant execute on function public.claim_emails(integer) to authenticated;

-- New "submitted" emails record their client too.
create or replace function public.queue_email(p_kind text, p_user_id uuid, p_assignment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.email_outbox (kind, to_user_id, to_email, to_name, assignment_id, client_name, assessment_kind, due_on, caused_by, client_id)
  select p_kind, u.id, lower(btrim(u.email)), au.display_name, a.id, c.display_name, a.kind, k.due_on, auth.uid(), c.id
  from auth.users u
  join public.app_users au on au.user_id = u.id
  join public.assignments a on a.id = p_assignment_id
  join public.clients c on c.id = a.subject_client_id
  left join public.campaigns k on k.id = a.campaign_id
  where u.id = p_user_id and coalesce(btrim(u.email), '') <> '';
end;
$$;

-- ---------------------------------------------------------------- 4. report PDFs kept as files

alter table public.report_releases
  alter column pdf drop not null,
  add column pdf_path text unique check (pdf_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.pdf$'),
  add column pdf_size integer check (pdf_size between 1000 and 20000000),
  add constraint report_releases_pdf_kept check ((pdf is not null) <> (pdf_path is not null));

-- A report's file is kept at <client id>/<assessment id>/<random id>.pdf.
-- These read the ids back from such a path.
create function public.report_file_client(p_path text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case when p_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.pdf$' then split_part(p_path, '/', 1)::uuid end;
$$;

-- Who may read a kept report file: the client's team, and the client
-- while the release is not withdrawn. A file not yet claimed by a release
-- (uploaded a moment before release_report records it) only by the
-- client's team. (A definer function, because the release's file columns
-- are not readable directly.)
create function public.can_read_report_file(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when exists (select 1 from public.report_releases r where r.pdf_path = p_path) then exists (
      select 1 from public.report_releases r
      where r.pdf_path = p_path
        and (public.can_release_for(r.client_id) or (r.withdrawn_at is null and r.client_id = public.my_client_id()))
    )
    else coalesce(public.can_release_for(public.report_file_client(p_path)), false)
  end;
$$;

revoke execute on function public.report_file_client(text), public.can_read_report_file(text) from public, anon;
grant execute on function public.report_file_client(text), public.can_read_report_file(text) to authenticated;

do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('released-reports', 'released-reports', false, 20000000, array['application/pdf'])
    on conflict (id) do nothing;

    -- The team member releasing a report puts its file in place first. Files
    -- are never changed or removed (no update or delete rule), like the
    -- release they belong to.
    execute $p$create policy "team adds report files" on storage.objects for insert to authenticated
      with check (bucket_id = 'released-reports' and public.can_release_for(public.report_file_client(name)))$p$;
    execute $p$create policy "allowed people read report files" on storage.objects for select to authenticated
      using (bucket_id = 'released-reports' and public.can_read_report_file(name))$p$;
  end if;
end;
$$;

drop function public.release_report(uuid, text, jsonb, text);

-- Releasing now records the report's file (already put in the bucket by
-- the team member releasing it) with its fingerprint and size; everything
-- else is checked as before.
create function public.release_report(
  p_assignment_id uuid,
  p_pdf_path text,
  p_pdf_sha256 text,
  p_pdf_size integer,
  p_snapshot jsonb,
  p_template_version text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.assignments;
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
  if coalesce(p_pdf_path, '') !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.pdf$'
     or split_part(p_pdf_path, '/', 1) <> a.subject_client_id::text
     or split_part(p_pdf_path, '/', 2) <> a.id::text then
    raise exception 'The report file is not in the right place.';
  end if;
  if coalesce(p_pdf_sha256, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'The report file''s fingerprint is missing.';
  end if;
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    if not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'released-reports' and o.name = p_pdf_path
        and coalesce((o.metadata ->> 'size')::bigint, p_pdf_size) = p_pdf_size
    ) then
      raise exception 'The report file has not been stored.';
    end if;
  end if;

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

  insert into public.report_releases
    (assignment_id, client_id, kind, pdf, pdf_path, pdf_size, pdf_sha256, snapshot, formula_version, library_version,
     template_version, released_by)
  values
    (a.id, a.subject_client_id, a.kind, null, p_pdf_path, p_pdf_size, p_pdf_sha256, p_snapshot,
     p_snapshot ->> 'formulaVersion', coalesce(p_snapshot ->> 'libraryVersion', ''), btrim(p_template_version), auth.uid())
  returning id into released;
  return released;
end;
$$;

revoke execute on function public.release_report(uuid, text, text, integer, jsonb, text) from public, anon, service_role;
grant execute on function public.release_report(uuid, text, text, integer, jsonb, text) to authenticated;

-- Where a release's PDF is: a kept file (with its fingerprint), or, for a
-- report released before 12 Dec 2026, inside the database (read with
-- released_report_pdf as before).
create function public.released_report_file(p_release_id uuid)
returns table (pdf_path text, pdf_sha256 text, kind text)
language sql
stable
security definer
set search_path = ''
as $$
  select r.pdf_path, r.pdf_sha256, r.kind
  from public.report_releases r
  where r.id = p_release_id
    and (public.can_release_for(r.client_id) or (r.withdrawn_at is null and r.client_id = public.my_client_id()));
$$;

revoke execute on function public.released_report_file(uuid) from public, anon, service_role;
grant execute on function public.released_report_file(uuid) to authenticated;

-- ---------------------------------------------------------------- permissions for the new helpers

revoke execute on function public.on_client_team(uuid) from public, anon, service_role;
grant execute on function public.on_client_team(uuid) to authenticated;
revoke execute on function public.client_team(uuid) from public, anon, service_role;
grant execute on function public.client_team(uuid) to authenticated;
