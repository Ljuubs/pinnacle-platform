-- Two changes from Mike's polish list (3 Dec 2026).
--
-- 1. Editable email wording. An Admin can change the wording of every
--    email on the Emails page. What they save is kept here, one row per
--    email; an email with no row uses the original wording in the code
--    (src/lib/email/templates.ts), and "Restore the original wording"
--    deletes the row. The app checks the wording before saving (known
--    placeholders only, never results, the house terms). Wording is not
--    secret, so anyone may read it: a password reset asked for on the
--    sign-in page is sent while nobody is signed in.
--
--    Each email now also keeps the subject and text it was sent with, so
--    the Emails page shows exactly what went out even after the wording
--    changes.
--
-- 2. Deleting a login for good (Mike chose this, 3 Dec 2026). Only an
--    Admin, never their own login, and only once its access has been
--    removed. The login goes (its sessions, two-factor and invitation with
--    it); everything else stays: the client profile, answers, reports, and
--    the record of emails sent to that address.

-- ---------------------------------------------------------------- email wording

create table public.email_wording (
  kind text primary key check (kind in ('invitation', 'reminder', 'report_ready', 'submitted', 'login_invitation', 'password_reset')),
  subject text not null check (btrim(subject) <> '' and char_length(subject) <= 150),
  body text not null check (btrim(body) <> '' and char_length(body) <= 3000),
  button text not null check (btrim(button) <> '' and char_length(button) <= 60),
  note text not null default '' check (char_length(note) <= 600),
  sign_off text not null check (btrim(sign_off) <> '' and char_length(sign_off) <= 200),
  updated_by uuid references auth.users (id) on delete set null,
  updated_by_name text,
  updated_at timestamptz not null default now()
);

-- Who changed it and when is set here, never taken from the app.
create function public.stamp_email_wording()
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

create trigger email_wording_stamp
before insert or update on public.email_wording
for each row execute function public.stamp_email_wording();

alter table public.email_wording enable row level security;

create policy "anyone reads email wording" on public.email_wording for select to anon, authenticated
  using (true);
create policy "admins add email wording" on public.email_wording for insert to authenticated
  with check (public.is_admin());
create policy "admins change email wording" on public.email_wording for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "admins restore email wording" on public.email_wording for delete to authenticated
  using (public.is_admin());

revoke all on public.email_wording from anon, authenticated, service_role;
grant select on public.email_wording to anon, authenticated;
grant insert, update, delete on public.email_wording to authenticated;
revoke execute on function public.stamp_email_wording() from public, anon, authenticated, service_role;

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
