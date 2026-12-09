-- Removes the fake test data loaded by load.sql, and anything the team later
-- added that hangs off it (for example a report re-released, a reminder, a
-- test-data client put into another cohort, or an added email sent to a
-- test-data cohort). Run in the Supabase SQL
-- editor before real client data arrives. See README.md in this folder.
--
-- Test-data rows are recognised by their ids, which all start "5eed".
-- Nothing else is touched: the three original fake clients, Mike's login
-- and any cohort the team made themselves stay as they are (a test-data
-- client is simply taken out of such a cohort).
--
-- Released reports, submitted assessments and stored scores are normally
-- kept forever, and the database refuses to delete them. For this one
-- transaction those rules are paused on the affected tables; they are back
-- in force when it ends, and if anything goes wrong nothing is deleted.

begin;

do $$
declare
  v_tables text[] := array['email_outbox', 'report_releases', 'domain_scores', 'answers', 'assignments', 'campaigns',
    'cohort_members', 'cohorts', 'client_notes', 'conversation_reads', 'messages', 'conversations', 'coach_clients', 'login_emails', 'removed_access', 'app_users',
    'account_invites', 'clients'];
  t text;
  v_clients uuid[];
  v_users uuid[];
  v_cohorts uuid[];
  v_assignments uuid[];
  v_conversations uuid[];
begin
  select coalesce(array_agg(id), '{}') into v_clients from public.clients where id::text like '5eed%';
  -- The test-data logins, and any login made later for a test-data client.
  select coalesce(array_agg(id), '{}') into v_users from auth.users
  where id::text like '5eed%'
     or id in (select user_id from public.app_users where client_id = any (v_clients))
     or id in (select user_id from public.removed_access where client_id = any (v_clients));
  select coalesce(array_agg(id), '{}') into v_cohorts from public.cohorts where id::text like '5eed%';
  select coalesce(array_agg(id), '{}') into v_assignments from public.assignments
  where id::text like '5eed%'
     or subject_client_id = any (v_clients) or respondent_client_id = any (v_clients)
     or campaign_id in (select id from public.campaigns where cohort_id = any (v_cohorts));

  foreach t in array v_tables loop
    execute format('alter table public.%I disable trigger user', t);
  end loop;

  delete from public.email_outbox where id::text like '5eed%' or assignment_id = any (v_assignments)
    or cohort_id = any (v_cohorts) or to_user_id = any (v_users);
  delete from public.report_releases where id::text like '5eed%' or assignment_id = any (v_assignments) or client_id = any (v_clients);
  delete from public.domain_scores where assignment_id = any (v_assignments);
  delete from public.answers where assignment_id = any (v_assignments);
  delete from public.assignments where id = any (v_assignments);
  delete from public.campaigns where cohort_id = any (v_cohorts);
  delete from public.cohort_members where cohort_id = any (v_cohorts) or client_id = any (v_clients);
  delete from public.cohorts where id = any (v_cohorts);
  -- Notes and messages about test-data clients, and private conversations
  -- with a test-data login. (Notes and messages a test-data coach wrote
  -- about other clients stay; they keep the writer's name.)
  delete from public.client_notes where client_id = any (v_clients);
  select coalesce(array_agg(id), '{}') into v_conversations from public.conversations
  where client_id = any (v_clients) or member_a = any (v_users) or member_b = any (v_users);
  delete from public.conversation_reads where conversation_id = any (v_conversations);
  delete from public.messages where conversation_id = any (v_conversations);
  delete from public.conversations where id = any (v_conversations);
  delete from public.coach_clients where client_id = any (v_clients) or coach_user_id = any (v_users);
  delete from public.login_emails where id::text like '5eed%' or to_user_id = any (v_users);
  delete from public.removed_access where user_id = any (v_users) or client_id = any (v_clients);
  delete from public.app_users where user_id = any (v_users) or client_id = any (v_clients);
  delete from public.account_invites where client_id = any (v_clients);
  -- Logins last: their two-factor records, identities and sessions go with them.
  delete from auth.users where id = any (v_users);
  delete from public.clients where id = any (v_clients);

  foreach t in array v_tables loop
    execute format('alter table public.%I enable trigger user', t);
  end loop;
end;
$$;

drop schema if exists test_data_load cascade;

commit;

select 'Test data removed' as result,
  (select count(*) from public.clients where id::text like '5eed%') as clients_left,
  (select count(*) from auth.users where id::text like '5eed%') as logins_left;
