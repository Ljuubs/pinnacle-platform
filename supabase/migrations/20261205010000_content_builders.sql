-- Build step 8: the builders. Admins edit the assessment content from the
-- dashboard instead of through a developer:
--
--  - Question sets: an Admin makes a draft (a copy of an existing version,
--    numbered one higher), then edits its questions: wording, domain,
--    reverse scoring, order; adds and removes questions. A draft becomes
--    locked for good the first time it is sent to anyone (a campaign, or any
--    assessment), and it can only be locked if every domain has at least one
--    question. Locked sets are never changed (rules from step 2).
--  - Narrative libraries: an Admin makes a draft (a copy of an existing
--    version, with a new version label such as 17.1), edits any of its 85
--    narratives, then publishes it. Publishing locks it for good and puts it
--    into use: every report not yet released now uses it. Released reports
--    are frozen copies and never change. An Admin can switch back to any
--    earlier published library.
--  - Domains: an Admin can rename a domain. Sections, the number of domains
--    and which end is healthy stay fixed (the report layout depends on them).
--
-- Only Admins who have passed two-factor login can change anything here (the
-- same is_admin() rule as everywhere else). Clients and coaches see only
-- locked question sets and published libraries, never drafts.

-- ---------------------------------------------------------------------------
-- Question sets

-- Who made a draft, and which version it was copied from.
alter table public.question_sets
  add column created_by uuid references auth.users (id),
  add column based_on uuid references public.question_sets (id);

-- Positions must stay unique within a set, but moving a question means two
-- rows briefly share a position inside one step. Checking at the end of the
-- step (deferred) allows that, and still refuses a real duplicate.
alter table public.questions
  drop constraint questions_question_set_id_position_key,
  add constraint questions_question_set_id_position_key unique (question_set_id, position) deferrable initially deferred;

alter table public.questions
  add constraint questions_text_length check (char_length(text) <= 400);

-- A set is locked the first time anyone is sent it, so nobody can change a
-- question someone has already answered. (Campaigns already lock their set
-- when they start; this covers every other way an assessment is created.)
create function public.lock_question_set_when_used()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.question_sets set locked_at = now() where id = new.question_set_id and locked_at is null;
  return new;
end;
$$;

create trigger assignments_lock_question_set
after insert on public.assignments
for each row execute function public.lock_question_set_when_used();

-- Sets already answered are locked now (on the live site: version 1).
update public.question_sets set locked_at = now()
where locked_at is null and id in (select question_set_id from public.assignments);

-- A set can only be locked when it is complete: every domain has at least one
-- question, so every domain can be scored.
create function public.check_question_set_complete()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  missing text;
begin
  if old.locked_at is null and new.locked_at is not null then
    select string_agg(d.name, ', ' order by d.position) into missing
    from public.domains d
    where not exists (select 1 from public.questions q where q.question_set_id = new.id and q.domain_id = d.id);
    if missing is not null then
      raise exception 'Question set % version % cannot be used yet: these domains have no questions: %.', new.name, new.version, missing;
    end if;
  end if;
  return new;
end;
$$;

-- Runs after the existing lock rule (triggers run in name order).
create trigger question_sets_require_complete
before update on public.question_sets
for each row execute function public.check_question_set_complete();

-- Make a draft: a copy of an existing version, numbered one above the
-- highest version of that name. Returns the new set's id.
create function public.create_question_set_draft(p_source uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  src public.question_sets;
  new_id uuid;
begin
  if not public.is_admin() then
    raise exception 'Only an Admin can make a question set draft.';
  end if;
  select * into src from public.question_sets where id = p_source;
  if not found then
    raise exception 'No such question set.';
  end if;
  insert into public.question_sets (name, version, source, created_by, based_on)
  values (
    src.name,
    (select max(version) + 1 from public.question_sets where name = src.name),
    'Draft copied from version ' || src.version || '.',
    auth.uid(),
    src.id
  )
  returning id into new_id;
  insert into public.questions (question_set_id, code, domain_id, position, text, reverse_scored)
  select new_id, code, domain_id, position, text, reverse_scored from public.questions where question_set_id = src.id;
  return new_id;
end;
$$;

-- Add a question to a draft, at the end of its domain's questions (or at the
-- end of the set, if the domain has none yet). Its code is new: one higher
-- than any code used by any version of this set, so a code always means the
-- same question across versions. Returns the new question's id.
create function public.add_question(p_set uuid, p_domain text, p_text text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.question_sets;
  at_position smallint;
  next_code integer;
  new_id uuid;
begin
  if not public.is_admin() then
    raise exception 'Only an Admin can add questions.';
  end if;
  select * into s from public.question_sets where id = p_set;
  if not found then
    raise exception 'No such question set.';
  end if;
  if s.locked_at is not null then
    raise exception 'Question set % version % is locked and cannot be changed.', s.name, s.version;
  end if;
  if not exists (select 1 from public.domains where id = p_domain) then
    raise exception 'No such domain.';
  end if;
  select coalesce(max(position), (select coalesce(max(position), 0) from public.questions where question_set_id = p_set)) + 1
    into at_position
    from public.questions where question_set_id = p_set and domain_id = p_domain;
  select coalesce(max(substring(q.code from 2)::integer), 0) + 1 into next_code
    from public.questions q join public.question_sets qs on qs.id = q.question_set_id
    where qs.name = s.name;
  update public.questions set position = position + 1 where question_set_id = p_set and position >= at_position;
  insert into public.questions (question_set_id, code, domain_id, position, text)
  values (p_set, 'q' || lpad(next_code::text, 2, '0'), p_domain, at_position, btrim(p_text))
  returning id into new_id;
  return new_id;
end;
$$;

-- Remove a question from a draft; the ones after it move up.
create function public.remove_question(p_question uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  q public.questions;
begin
  if not public.is_admin() then
    raise exception 'Only an Admin can remove questions.';
  end if;
  select * into q from public.questions where id = p_question;
  if not found then
    raise exception 'No such question.';
  end if;
  delete from public.questions where id = p_question; -- the lock rule refuses this for a locked set
  update public.questions set position = position - 1 where question_set_id = q.question_set_id and position > q.position;
end;
$$;

-- Move a question one place up (-1) or down (+1) among the questions of the
-- same report section, which is the order clients see them in.
create function public.move_question(p_question uuid, p_direction integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  q public.questions;
  sec text;
  other public.questions;
begin
  if not public.is_admin() then
    raise exception 'Only an Admin can reorder questions.';
  end if;
  if p_direction not in (-1, 1) then
    raise exception 'A question moves one place up or down.';
  end if;
  select * into q from public.questions where id = p_question;
  if not found then
    raise exception 'No such question.';
  end if;
  select section_id into sec from public.domains where id = q.domain_id;
  select o.* into other
  from public.questions o join public.domains d on d.id = o.domain_id
  where o.question_set_id = q.question_set_id and d.section_id = sec
    and case when p_direction < 0 then o.position < q.position else o.position > q.position end
  order by case when p_direction < 0 then -o.position else o.position end
  limit 1;
  if not found then
    return; -- already first (or last) in its section
  end if;
  update public.questions set position = other.position where id = q.id;
  update public.questions set position = q.position where id = other.id;
end;
$$;

-- Delete a draft that is no longer wanted (never a locked set).
create function public.delete_question_set_draft(p_set uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only an Admin can delete a draft.';
  end if;
  if exists (select 1 from public.question_sets where based_on = p_set) then
    update public.question_sets set based_on = null where based_on = p_set and locked_at is null;
  end if;
  delete from public.questions where question_set_id = p_set; -- the lock rule refuses this for a locked set
  delete from public.question_sets where id = p_set;
end;
$$;

-- ---------------------------------------------------------------------------
-- Narrative libraries

alter table public.narrative_libraries
  add column published_at timestamptz,
  add column created_by uuid references auth.users (id),
  add column based_on uuid references public.narrative_libraries (id);

-- The library loaded from Appendix 3 of the Frameworks v17.0 is published.
update public.narrative_libraries set published_at = created_at;

alter table public.narratives
  add constraint narratives_body_length check (char_length(body) <= 4000);

-- A published library and its narratives never change and are never deleted.
create function public.prevent_published_library_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.published_at is not null then
    raise exception 'Narrative library % % is published and cannot be changed.', old.name, old.version;
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger narrative_libraries_lock
before update or delete on public.narrative_libraries
for each row execute function public.prevent_published_library_changes();

create function public.prevent_published_narrative_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') and exists (
    select 1 from public.narrative_libraries l where l.id = old.library_id and l.published_at is not null
  ) then
    raise exception 'This narrative belongs to a published library and cannot be changed.';
  end if;
  if tg_op in ('INSERT', 'UPDATE') and exists (
    select 1 from public.narrative_libraries l where l.id = new.library_id and l.published_at is not null
  ) then
    raise exception 'Narratives cannot be added to a published library.';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger narratives_lock
before insert or update or delete on public.narratives
for each row execute function public.prevent_published_narrative_changes();

-- Which library reports use: one row, always a published library.
create table public.content_settings (
  id boolean primary key default true check (id),
  narrative_library_id uuid not null references public.narrative_libraries (id),
  changed_at timestamptz not null default now(),
  changed_by uuid references auth.users (id)
);

insert into public.content_settings (narrative_library_id)
select id from public.narrative_libraries where name = 'Pinnacle Leadership Frameworks' and version = '17.0';

create function public.check_library_in_use_published()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from public.narrative_libraries where id = new.narrative_library_id and published_at is not null) then
    raise exception 'Only a published narrative library can be used for reports.';
  end if;
  return new;
end;
$$;

create trigger content_settings_published_only
before insert or update on public.content_settings
for each row execute function public.check_library_in_use_published();

-- Make a draft library: a copy of an existing one, with a new version label.
create function public.create_narrative_library_draft(p_source uuid, p_version text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  src public.narrative_libraries;
  new_id uuid;
begin
  if not public.is_admin() then
    raise exception 'Only an Admin can make a narrative library draft.';
  end if;
  if p_version is null or p_version !~ '^[0-9A-Za-z][0-9A-Za-z. -]{0,19}$' then
    raise exception 'A version label is up to 20 letters, numbers, dots or spaces, such as 17.1.';
  end if;
  select * into src from public.narrative_libraries where id = p_source;
  if not found then
    raise exception 'No such narrative library.';
  end if;
  if exists (select 1 from public.narrative_libraries where name = src.name and version = btrim(p_version)) then
    raise exception 'Version % already exists.', btrim(p_version);
  end if;
  insert into public.narrative_libraries (name, version, source, created_by, based_on)
  values (src.name, btrim(p_version), 'Draft copied from version ' || src.version || '.', auth.uid(), src.id)
  returning id into new_id;
  insert into public.narratives (library_id, domain_id, score_range, body)
  select new_id, domain_id, score_range, body from public.narratives where library_id = src.id;
  return new_id;
end;
$$;

-- Publish a draft: lock it for good and use it for every report not yet released.
create function public.publish_narrative_library(p_library uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.narrative_libraries;
  have integer;
  need integer;
begin
  if not public.is_admin() then
    raise exception 'Only an Admin can publish a narrative library.';
  end if;
  select * into l from public.narrative_libraries where id = p_library;
  if not found then
    raise exception 'No such narrative library.';
  end if;
  if l.published_at is not null then
    raise exception 'This library is already published.';
  end if;
  select count(*) into have from public.narratives where library_id = p_library;
  select count(*) * 5 into need from public.domains;
  if have <> need then
    raise exception 'A library needs a narrative for every domain and score range (% of % present).', have, need;
  end if;
  update public.narrative_libraries set published_at = now() where id = p_library;
  update public.content_settings set narrative_library_id = p_library, changed_at = now(), changed_by = auth.uid() where id;
end;
$$;

-- Use an earlier published library again.
create function public.use_narrative_library(p_library uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only an Admin can choose the narrative library.';
  end if;
  update public.content_settings set narrative_library_id = p_library, changed_at = now(), changed_by = auth.uid() where id;
end;
$$;

-- Delete a draft library that is no longer wanted (never a published one).
create function public.delete_narrative_library_draft(p_library uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only an Admin can delete a draft.';
  end if;
  update public.narrative_libraries set based_on = null where based_on = p_library and published_at is null;
  delete from public.narratives where library_id = p_library; -- the lock rule refuses this for a published library
  delete from public.narrative_libraries where id = p_library;
end;
$$;

-- ---------------------------------------------------------------------------
-- Domains: names only, kept short enough for the report's chart labels.

alter table public.domains add constraint domains_name_length check (char_length(name) <= 40);

-- ---------------------------------------------------------------------------
-- Who sees and changes what

-- Drafts are for Admins only; everyone else sees locked sets and published libraries.
drop policy "signed-in users read question sets" on public.question_sets;
create policy "see question sets" on public.question_sets for select to authenticated
  using (public.is_admin() or (locked_at is not null and public.my_role() is not null));

drop policy "signed-in users read questions" on public.questions;
create policy "see questions" on public.questions for select to authenticated
  using (
    public.is_admin()
    or (public.my_role() is not null and exists (
      select 1 from public.question_sets s where s.id = question_set_id and s.locked_at is not null
    ))
  );

drop policy "team reads narrative libraries" on public.narrative_libraries;
create policy "team reads narrative libraries" on public.narrative_libraries for select to authenticated
  using (public.is_admin() or (public.my_role() = 'coach' and published_at is not null));

drop policy "team reads narratives" on public.narratives;
create policy "team reads narratives" on public.narratives for select to authenticated
  using (
    public.is_admin()
    or (public.my_role() = 'coach' and exists (
      select 1 from public.narrative_libraries l where l.id = library_id and l.published_at is not null
    ))
  );

create policy "admins edit draft questions" on public.questions for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "admins edit draft narratives" on public.narratives for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "admins rename domains" on public.domains for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

alter table public.content_settings enable row level security;
create policy "team reads content settings" on public.content_settings for select to authenticated
  using (public.my_role() in ('admin', 'coach'));

-- Table rights: only the columns the builders edit. Everything else goes
-- through the functions above, which check for an Admin themselves.
grant update (text, domain_id, reverse_scored) on public.questions to authenticated;
grant update (body) on public.narratives to authenticated;
grant update (name) on public.domains to authenticated;
grant select on public.content_settings to authenticated;
revoke all on public.content_settings from anon, service_role;

revoke execute on function
  public.create_question_set_draft(uuid), public.add_question(uuid, text, text), public.remove_question(uuid),
  public.move_question(uuid, integer), public.delete_question_set_draft(uuid),
  public.create_narrative_library_draft(uuid, text), public.publish_narrative_library(uuid),
  public.use_narrative_library(uuid), public.delete_narrative_library_draft(uuid)
  from public, anon;
grant execute on function
  public.create_question_set_draft(uuid), public.add_question(uuid, text, text), public.remove_question(uuid),
  public.move_question(uuid, integer), public.delete_question_set_draft(uuid),
  public.create_narrative_library_draft(uuid, text), public.publish_narrative_library(uuid),
  public.use_narrative_library(uuid), public.delete_narrative_library_draft(uuid)
  to authenticated;
revoke execute on function public.lock_question_set_when_used(), public.check_question_set_complete(),
  public.prevent_published_library_changes(), public.prevent_published_narrative_changes(),
  public.check_library_in_use_published()
  from public, anon, authenticated;
