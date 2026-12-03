-- Deleting a client profile made by mistake (Mike, 3 Dec 2026).
--
-- Only an Admin, and only while the profile is empty: no answer has ever been
-- saved for it (not even an autosaved one) and no report has been released.
-- Anything with real content stays forever, as before. Deleting removes the
-- profile together with what only exists because of it: its unanswered
-- assessments and their notification records, its cohort places, its coach
-- assignments, a login prepared for it, and its login (if it has one).

create function public.delete_empty_client(p_client_id uuid)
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
  -- The login goes too (its sessions, two-factor and invitation with it).
  delete from public.removed_access where user_id = any (login_ids);
  delete from public.app_users where user_id = any (login_ids);
  delete from auth.users where id = any (login_ids);
  delete from public.clients where id = p_client_id;
end;
$$;

revoke execute on function public.delete_empty_client(uuid) from public, anon, authenticated, service_role;
grant execute on function public.delete_empty_client(uuid) to authenticated;
