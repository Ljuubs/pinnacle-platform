-- Report release and notification emails (build step 6).
--
--   Released report  a frozen copy of one assessment's report (the exact PDF
--                    and the data it was drawn from), made when an Admin
--                    releases it. Only then can the client see it.
--   Email outbox     every notification email, recorded before it is sent.
--                    The database decides who receives what; the app only
--                    delivers what is waiting here.
--
-- Rules the database enforces:
--  - Only an Admin releases a report, only once it is submitted, and only a
--    report whose scores and score ranges match the stored scores.
--  - A released copy is never changed or deleted. An Admin can withdraw it
--    (the client then cannot see it); the copy is kept, and the report can be
--    released again as a new copy.
--  - A client sees only their own released, not withdrawn, reports. A coach
--    sees whether a report of their client has been released, never the
--    copy itself (it holds every section).
--  - Emails never hold results: only names, the kind of assessment and the
--    due date. Who receives each email:
--      invitation    the client, when a campaign sends them an assessment
--      reminder      the client, when an Admin or their coach presses
--                    "Send reminder" (at most once a day per assessment)
--      submitted     every Admin and the client's coaches, when the client
--                    submits
--      report_ready  the client, when their report is released
--    A client with no login yet receives nothing.
--
-- The secret key still has no rights on any table: emails are delivered by
-- the app acting as the person whose action caused them (or as an Admin
-- retrying), through claim_emails and finish_email below.

-- ---------------------------------------------------------------- released reports

create table public.report_releases (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments (id),
  client_id uuid not null references public.clients (id),
  kind text not null check (kind in ('pre', 'post')),
  pdf bytea not null check (octet_length(pdf) between 1000 and 20000000),
  pdf_sha256 text not null,
  -- The report data the PDF was drawn from (scores, narratives, fixed text).
  snapshot jsonb not null,
  formula_version text not null,
  library_version text not null,
  template_version text not null,
  released_by uuid references auth.users (id) on delete set null,
  released_at timestamptz not null default now(),
  withdrawn_by uuid references auth.users (id) on delete set null,
  withdrawn_at timestamptz
);

-- At most one current (not withdrawn) release per assessment.
create unique index report_releases_current on public.report_releases (assignment_id) where withdrawn_at is null;
create index report_releases_client_idx on public.report_releases (client_id);

-- A released copy never changes; the only change is withdrawing it, once.
create function public.keep_report_release()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'A released report cannot be deleted.';
  end if;
  if old.withdrawn_at is not null then
    raise exception 'This release has already been withdrawn.';
  end if;
  if (to_jsonb(new) - 'withdrawn_at' - 'withdrawn_by') <> (to_jsonb(old) - 'withdrawn_at' - 'withdrawn_by')
     or new.withdrawn_at is null then
    raise exception 'A released report cannot be changed, only withdrawn.';
  end if;
  return new;
end;
$$;

create trigger report_releases_keep
before update or delete on public.report_releases
for each row execute function public.keep_report_release();

-- Releases a submitted report to its client. The app builds the report
-- (already checked against the raw answers), renders the PDF and sends
-- both; the database checks the caller is an Admin and that every score and
-- score range in the report matches the stored scores, then keeps the copy.
create function public.release_report(p_assignment_id uuid, p_pdf_base64 text, p_snapshot jsonb, p_template_version text)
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
  if not public.is_admin() then
    raise exception 'Only an Admin can release a report.';
  end if;
  select * into a from public.assignments where id = p_assignment_id for update;
  if not found then
    raise exception 'No such assessment.';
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

-- Withdraws a release: the client can no longer see it. The copy is kept.
create function public.withdraw_report(p_release_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only an Admin can withdraw a report.';
  end if;
  update public.report_releases set withdrawn_at = now(), withdrawn_by = auth.uid()
  where id = p_release_id and withdrawn_at is null;
  if not found then
    raise exception 'No such released report.';
  end if;
end;
$$;

-- The released PDF, as base64 text: for an Admin, or for the client it
-- belongs to while it is not withdrawn. Nobody else gets it (coaches
-- included, because it holds every section).
create function public.released_report_pdf(p_release_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select encode(r.pdf, 'base64')
  from public.report_releases r
  where r.id = p_release_id
    and (public.is_admin() or (r.withdrawn_at is null and r.client_id = public.my_client_id()));
$$;

alter table public.report_releases enable row level security;

create policy "see allowed releases" on public.report_releases for select to authenticated
  using (
    public.is_admin()
    or public.coach_has_client(client_id)
    or (withdrawn_at is null and client_id = public.my_client_id())
  );

-- Signed-in users may read a release's details, never the PDF or the
-- snapshot columns directly (those only through released_report_pdf).
revoke all on public.report_releases from anon, authenticated, service_role;
grant select (id, assignment_id, client_id, kind, pdf_sha256, formula_version, library_version, template_version,
              released_by, released_at, withdrawn_by, withdrawn_at)
  on public.report_releases to authenticated;

-- ---------------------------------------------------------------- email outbox

create table public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('invitation', 'reminder', 'submitted', 'report_ready')),
  to_user_id uuid references auth.users (id) on delete set null,
  to_email text not null,
  to_name text not null,
  assignment_id uuid not null references public.assignments (id),
  -- Who the email is about, and the assessment: never any result.
  client_name text not null,
  assessment_kind text not null check (assessment_kind in ('pre', 'post')),
  due_on date,
  -- The login whose action queued it; that person's session delivers it.
  caused_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending', 'sent', 'held', 'failed', 'expired')),
  claimed_at timestamptz,
  attempts smallint not null default 0,
  sent_at timestamptz,
  provider_message_id text,
  note text
);

create index email_outbox_pending_idx on public.email_outbox (created_at) where status = 'pending';
create index email_outbox_assignment_idx on public.email_outbox (assignment_id, kind);

-- Queues one email to one login about one assessment. Internal: called only
-- by the triggers and functions below.
create function public.queue_email(p_kind text, p_user_id uuid, p_assignment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.email_outbox (kind, to_user_id, to_email, to_name, assignment_id, client_name, assessment_kind, due_on, caused_by)
  select p_kind, u.id, lower(btrim(u.email)), au.display_name, a.id, c.display_name, a.kind, k.due_on, auth.uid()
  from auth.users u
  join public.app_users au on au.user_id = u.id
  join public.assignments a on a.id = p_assignment_id
  join public.clients c on c.id = a.subject_client_id
  left join public.campaigns k on k.id = a.campaign_id
  where u.id = p_user_id and coalesce(btrim(u.email), '') <> '';
end;
$$;

-- The login of the client who answers an assessment, if they have one.
create function public.respondent_login(p_assignment_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select au.user_id
  from public.assignments a
  join public.app_users au on au.client_id = a.respondent_client_id and au.role = 'client'
  where a.id = p_assignment_id;
$$;

-- Invitation: when a campaign sends an assessment.
create function public.email_on_assignment_sent()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  login uuid := public.respondent_login(new.id);
begin
  if new.campaign_id is not null and login is not null then
    perform public.queue_email('invitation', login, new.id);
  end if;
  return new;
end;
$$;

create trigger assignments_email_sent
after insert on public.assignments
for each row execute function public.email_on_assignment_sent();

-- Submitted: tell every Admin and the client's coaches.
create function public.email_on_assignment_submitted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  member uuid;
begin
  if old.completed_at is null and new.completed_at is not null then
    for member in
      select au.user_id from public.app_users au where au.role = 'admin'
      union
      select cc.coach_user_id from public.coach_clients cc where cc.client_id = new.subject_client_id
    loop
      perform public.queue_email('submitted', member, new.id);
    end loop;
  end if;
  return new;
end;
$$;

create trigger assignments_email_submitted
after update of completed_at on public.assignments
for each row execute function public.email_on_assignment_submitted();

-- Report ready: when a report is released.
create function public.email_on_report_released()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  login uuid := public.respondent_login(new.assignment_id);
begin
  if login is not null then
    perform public.queue_email('report_ready', login, new.assignment_id);
  end if;
  return new;
end;
$$;

create trigger report_releases_email
after insert on public.report_releases
for each row execute function public.email_on_report_released();

-- Reminder: an Admin, or a coach of this client, reminds a client who has
-- not yet submitted. At most once in 24 hours per assessment.
create function public.send_reminder(p_assignment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.assignments;
  login uuid;
begin
  select * into a from public.assignments where id = p_assignment_id for update;
  if not found or not coalesce(public.is_admin() or public.coach_has_client(a.subject_client_id), false) then
    raise exception 'No such assessment.';
  end if;
  if a.completed_at is not null then
    raise exception 'This assessment has already been submitted.';
  end if;
  login := public.respondent_login(a.id);
  if login is null then
    raise exception 'This client has no login yet, so there is no one to email.';
  end if;
  if exists (
    select 1 from public.email_outbox e
    where e.assignment_id = a.id and e.kind = 'reminder' and e.created_at > now() - interval '24 hours'
  ) then
    raise exception 'A reminder was already sent in the last 24 hours.';
  end if;
  perform public.queue_email('reminder', login, a.id);
end;
$$;

-- When each visible assessment was last emailed (invitation or reminder),
-- for the team's status pages. Dates only.
create function public.last_reminders()
returns table (assignment_id uuid, last_invited_at timestamptz, last_reminded_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id,
         (select max(e.created_at) from public.email_outbox e where e.assignment_id = a.id and e.kind = 'invitation'),
         (select max(e.created_at) from public.email_outbox e where e.assignment_id = a.id and e.kind = 'reminder')
  from public.assignments a
  where public.is_admin() or public.coach_has_client(a.subject_client_id);
$$;

-- Delivery, step 1: claim waiting emails to send now. A person claims the
-- emails their own action caused; an Admin can claim any (to retry).
-- Emails left unsent for a day are marked expired rather than sent late,
-- and a claim that was never finished can be retried after 5 minutes.
create function public.claim_emails(p_limit integer default 20)
returns table (id uuid, kind text, to_email text, to_name text, client_name text, assessment_kind text, due_on date)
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
  returning e.id, e.kind, e.to_email, e.to_name, e.client_name, e.assessment_kind, e.due_on;
end;
$$;

-- Delivery, step 2: record what happened to a claimed email.
--   sent    delivered to the email service
--   held    deliberately not sent (for example, not on the allowed list)
--   failed  the service refused it; tried again later, up to 5 times
create function public.finish_email(p_id uuid, p_result text, p_provider_message_id text default null, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_result not in ('sent', 'held', 'failed') then
    raise exception 'Unknown result.';
  end if;
  update public.email_outbox e
  set status = case
                 when p_result = 'failed' and e.attempts < 5 then 'pending'
                 else p_result
               end,
      sent_at = case when p_result = 'sent' then now() end,
      provider_message_id = left(p_provider_message_id, 200),
      note = left(p_note, 500),
      claimed_at = case when p_result = 'failed' then null else e.claimed_at end
  where e.id = p_id
    and e.status = 'pending'
    and e.claimed_at is not null
    and (public.is_admin() or e.caused_by = auth.uid());
  if not found then
    raise exception 'No such claimed email.';
  end if;
end;
$$;

alter table public.email_outbox enable row level security;

-- Admins can read the outbox (the emails page); nobody writes it directly.
create policy "admins read the outbox" on public.email_outbox for select to authenticated
  using (public.is_admin());

revoke all on public.email_outbox from anon, authenticated, service_role;
grant select on public.email_outbox to authenticated;

-- ---------------------------------------------------------------- function rights

revoke execute on function public.keep_report_release(), public.queue_email(text, uuid, uuid),
  public.respondent_login(uuid), public.email_on_assignment_sent(), public.email_on_assignment_submitted(),
  public.email_on_report_released()
  from public, anon, authenticated, service_role;
revoke execute on function public.release_report(uuid, text, jsonb, text), public.withdraw_report(uuid),
  public.released_report_pdf(uuid), public.send_reminder(uuid), public.last_reminders(),
  public.claim_emails(integer), public.finish_email(uuid, text, text, text)
  from public, anon, service_role;
grant execute on function public.release_report(uuid, text, jsonb, text), public.withdraw_report(uuid),
  public.released_report_pdf(uuid), public.send_reminder(uuid), public.last_reminders(),
  public.claim_emails(integer), public.finish_email(uuid, text, text, text)
  to authenticated;
