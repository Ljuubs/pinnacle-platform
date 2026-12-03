-- Two changes from Mike's polish list (3 Dec 2026).
--
-- 1. An email template library (Mike, 3 Dec 2026). Admins change the
--    wording of the six built-in emails, add emails of their own, and make
--    merge tags. The app checks wording before saving (known merge tags
--    only, never results, the house terms).
--
--    Each email now also keeps the subject and text it was sent with, so
--    the Emails page shows exactly what went out even after the wording
--    changes.
--
--    Emails an Admin adds are sent by hand to a cohort or some of its
--    members (queue_custom_emails).
--
-- 2. Deleting a login for good (Mike chose this, 3 Dec 2026). Only an
--    Admin, never their own login, and only once its access has been
--    removed. The login goes (its sessions, two-factor and invitation with
--    it); everything else stays: the client profile, answers, reports, and
--    the record of emails sent to that address.

-- ---------------------------------------------------------------- the template library

-- One row per email in the library. A built-in email (built_in set) has a
-- row only once an Admin has changed its wording; without one it uses the
-- original wording in the code. An email an Admin adds has no built_in.
-- The message (body) is the formatting editor's document; the app checks
-- every part of it before saving and builds the email's HTML itself.
create table public.email_templates (
  id uuid primary key default gen_random_uuid(),
  built_in text unique check (built_in in ('invitation', 'reminder', 'report_ready', 'submitted', 'login_invitation', 'password_reset')),
  name text check (name is null or (btrim(name) <> '' and char_length(name) <= 80)),
  subject text not null check (btrim(subject) <> '' and char_length(subject) <= 150),
  body jsonb not null check (jsonb_typeof(body) = 'object' and body ->> 'type' = 'doc' and octet_length(body::text) <= 200000),
  created_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  updated_by_name text,
  updated_at timestamptz not null default now(),
  -- Built-in emails take their name from the code; added ones need their own.
  check ((built_in is null) = (name is not null))
);

-- Merge tags an Admin makes: a name and the text it stands for. The tags
-- the platform fills from its records are defined in the code.
create table public.email_merge_tags (
  name text primary key check (name ~ '^[a-z][a-z0-9 -]{0,29}$'),
  value text not null check (btrim(value) <> '' and char_length(value) <= 300),
  updated_by uuid references auth.users (id) on delete set null,
  updated_by_name text,
  updated_at timestamptz not null default now()
);

-- Who changed it and when is set here, never taken from the app.
create function public.stamp_email_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_by := auth.uid();
  new.updated_by_name := (select display_name from public.app_users where user_id = auth.uid());
  new.updated_at := now();
  return new;
end;
$$;

create trigger email_templates_stamp
before insert or update on public.email_templates
for each row execute function public.stamp_email_change();

create trigger email_merge_tags_stamp
before insert or update on public.email_merge_tags
for each row execute function public.stamp_email_change();

alter table public.email_templates enable row level security;
alter table public.email_merge_tags enable row level security;

-- Wording is not secret, and a password reset asked for on the sign-in page
-- is sent while nobody is signed in, so anyone may read it. Only Admins
-- change it.
create policy "anyone reads email templates" on public.email_templates for select to anon, authenticated using (true);
create policy "admins add email templates" on public.email_templates for insert to authenticated with check (public.is_admin());
create policy "admins change email templates" on public.email_templates for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "admins delete email templates" on public.email_templates for delete to authenticated using (public.is_admin());

create policy "anyone reads merge tags" on public.email_merge_tags for select to anon, authenticated using (true);
create policy "admins add merge tags" on public.email_merge_tags for insert to authenticated with check (public.is_admin());
create policy "admins change merge tags" on public.email_merge_tags for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "admins delete merge tags" on public.email_merge_tags for delete to authenticated using (public.is_admin());

revoke all on public.email_templates, public.email_merge_tags from anon, authenticated, service_role;
grant select on public.email_templates, public.email_merge_tags to anon, authenticated;
grant insert, update, delete on public.email_templates, public.email_merge_tags to authenticated;
-- The built-in marker never changes once a row exists.
revoke update on public.email_templates from authenticated;
grant update (name, subject, body) on public.email_templates to authenticated;
revoke execute on function public.stamp_email_change() from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- what each email said

alter table public.email_outbox
  add column sent_subject text,
  add column sent_text text;

drop function public.finish_email(uuid, text, text, text);

create function public.finish_email(
  p_id uuid,
  p_result text,
  p_provider_message_id text default null,
  p_note text default null,
  p_subject text default null,
  p_text text default null
)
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
      sent_subject = case when p_result = 'sent' then left(p_subject, 300) else e.sent_subject end,
      sent_text = case when p_result = 'sent' then left(p_text, 6000) else e.sent_text end,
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

revoke execute on function public.finish_email(uuid, text, text, text, text, text) from public, anon, service_role;
grant execute on function public.finish_email(uuid, text, text, text, text, text) to authenticated;

-- ---------------------------------------------------------------- sending an added email

-- An email an Admin added to the library is sent by hand (Mike, 3 Dec
-- 2026): an Admin chooses a cohort, or some of its members, and the app
-- prepares each person's copy (merge tags filled in, HTML built from the
-- checked message) and queues it here. It is then delivered like every
-- other email. Only members with a login get it.
alter table public.email_outbox
  drop constraint email_outbox_kind_check,
  add constraint email_outbox_kind_check check (kind in ('invitation', 'reminder', 'submitted', 'report_ready', 'custom')),
  alter column assignment_id drop not null,
  alter column assessment_kind drop not null,
  add column template_id uuid references public.email_templates (id) on delete set null,
  add column template_name text,
  add column cohort_id uuid references public.cohorts (id),
  add column prepared_subject text,
  add column prepared_text text,
  add column prepared_html text,
  add constraint email_outbox_custom_check check (
    case when kind = 'custom'
      then template_name is not null and cohort_id is not null and prepared_subject is not null
           and prepared_text is not null and prepared_html is not null and assignment_id is null
      else assignment_id is not null and assessment_kind is not null
    end
  );

create function public.queue_custom_emails(p_template_id uuid, p_cohort_id uuid, p_emails jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.email_templates;
  e jsonb;
  who record;
  queued integer := 0;
begin
  if not public.is_admin() then
    raise exception 'Only an Admin can send emails from the library.';
  end if;
  select * into t from public.email_templates where id = p_template_id and built_in is null;
  if not found then
    raise exception 'There is no such email in the library.';
  end if;
  if jsonb_typeof(p_emails) <> 'array' or jsonb_array_length(p_emails) = 0 then
    raise exception 'Choose at least one person.';
  end if;
  if jsonb_array_length(p_emails) > 200 then
    raise exception 'At most 200 people at a time.';
  end if;
  for e in select value from jsonb_array_elements(p_emails) loop
    select c.display_name as client_name, u.display_name as to_name, au.email as to_email, u.user_id
      into who
      from public.cohort_members m
      join public.clients c on c.id = m.client_id
      join public.app_users u on u.client_id = c.id
      join auth.users au on au.id = u.user_id
      where m.cohort_id = p_cohort_id and m.client_id = (e ->> 'client_id')::uuid
        and not exists (select 1 from public.removed_access r where r.user_id = u.user_id);
    if not found then
      raise exception 'Everyone must be a member of the cohort with a login.';
    end if;
    if coalesce(btrim(e ->> 'subject'), '') = '' or char_length(e ->> 'subject') > 300
       or coalesce(e ->> 'text', '') = '' or char_length(e ->> 'text') > 20000
       or coalesce(e ->> 'html', '') = '' or char_length(e ->> 'html') > 100000 then
      raise exception 'An email was not prepared properly.';
    end if;
    insert into public.email_outbox (kind, to_user_id, to_email, to_name, client_name, cohort_id, template_id, template_name,
                                     prepared_subject, prepared_text, prepared_html, caused_by)
    values ('custom', who.user_id, who.to_email, who.to_name, who.client_name, p_cohort_id, t.id, t.name,
            e ->> 'subject', e ->> 'text', e ->> 'html', auth.uid());
    queued := queued + 1;
  end loop;
  return queued;
end;
$$;

revoke execute on function public.queue_custom_emails(uuid, uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.queue_custom_emails(uuid, uuid, jsonb) to authenticated;

-- Delivery now also hands over a prepared copy, when there is one.
drop function public.claim_emails(integer);

create function public.claim_emails(p_limit integer default 20)
returns table (id uuid, kind text, to_email text, to_name text, client_name text, assessment_kind text, due_on date,
               prepared_subject text, prepared_text text, prepared_html text)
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
            e.prepared_subject, e.prepared_text, e.prepared_html;
end;
$$;

revoke execute on function public.claim_emails(integer) from public, anon, service_role;
grant execute on function public.claim_emails(integer) to authenticated;

-- ---------------------------------------------------------------- deleting a login

create function public.delete_removed_login(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.check_admin_acting_on(p_user_id);
  perform 1 from public.removed_access where user_id = p_user_id for update;
  if not found then
    raise exception 'Remove this login''s access first; only a login without access can be deleted.';
  end if;
  begin
    -- removed_access and any invitation go with it (they cascade).
    delete from auth.users where id = p_user_id;
  exception when foreign_key_violation then
    raise exception 'This login made changes to the assessment content, which keep its name, so it cannot be deleted.';
  end;
end;
$$;

revoke execute on function public.delete_removed_login(uuid) from public, anon, authenticated, service_role;
grant execute on function public.delete_removed_login(uuid) to authenticated;
