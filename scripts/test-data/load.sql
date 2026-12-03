-- Loads the fake test data (src/lib/test-data/) into the database.
-- Run in the Supabase SQL editor AFTER fetch.sql has put the parts in
-- test_data_load.parts. See README.md in this folder.
--
-- The data is history (cohorts that ran in 2026), so rows are written
-- directly with their past dates, with the tables' own triggers paused for
-- this one transaction: otherwise the database would stamp everything with
-- today's date and queue real emails. In place of those triggers, this
-- script checks every rule they would have checked (answers complete,
-- scores matching the answers, display values and score ranges, released
-- reports matching the stored scores) and undoes everything if any fails.
-- No email is queued or sent: the email records are written as history,
-- each marked "Test data: recorded only. No email was sent."

begin;

do $$
declare
  core jsonb := (select body from test_data_load.parts where name = 'core');
  v_admin uuid;
  v_admin_email text;
  v_admin_name text;
  v_qset uuid;
  v_live jsonb;
  v_tables text[] := array['clients', 'cohorts', 'cohort_members', 'campaigns', 'app_users', 'coach_clients',
    'coach_sections', 'login_emails', 'assignments', 'answers', 'domain_scores', 'email_outbox', 'report_releases'];
  t text;
  n integer;
begin
  if core is null then
    raise exception 'The test data has not been fetched yet (run fetch.sql first).';
  end if;
  if exists (select 1 from public.clients where id::text like '5eed%') then
    raise exception 'The test data is already loaded. Run remove.sql first to load it again.';
  end if;
  if (select count(*) from test_data_load.parts where name like 'release-%') <> jsonb_array_length(core -> 'releases') then
    raise exception 'Some released reports have not been fetched yet (run fetch.sql to the end).';
  end if;

  -- The Admin who did everything in the story: Mike, or else the first Admin.
  select a.user_id, lower(u.email), a.display_name into v_admin, v_admin_email, v_admin_name
  from public.app_users a join auth.users u on u.id = a.user_id
  where a.role = 'admin'
  order by (lower(u.email) = 'mike@pinnaclepsychedelicleaders.com') desc, a.created_at
  limit 1;
  if v_admin is null then
    raise exception 'There is no Admin login to record as the person who did these steps.';
  end if;

  select id into v_qset from public.question_sets
  where name = 'Summit assessment' and version = (core ->> 'questionSetVersion')::integer;

  -- The reports were made from the content in content/; the live content must be the same.
  select jsonb_build_object(
    'domains', (select md5(string_agg(d.id || '|' || d.name || '|' || s.id || '|' || s.name || '|' || d.high_score_is_healthy::text,
                                      E'\n' order by s.position, d.position))
                from public.domains d join public.sections s on s.id = d.section_id),
    'questions', (select md5(string_agg(q.code || '|' || q.domain_id || '|' || q.text || '|' || q.reverse_scored::text,
                                        E'\n' order by q.position))
                  from public.questions q where q.question_set_id = v_qset),
    'narratives', (select md5(string_agg(n.domain_id || '|' || n.score_range::text || '|' || n.body,
                                         E'\n' order by s.position, d.position, n.score_range))
                   from public.content_settings c
                   join public.narratives n on n.library_id = c.narrative_library_id
                   join public.domains d on d.id = n.domain_id
                   join public.sections s on s.id = d.section_id)
  ) into v_live;
  if v_live <> core -> 'fingerprint' then
    raise exception 'The live content differs from the content the test data was made from: %', v_live;
  end if;
  if (select l.name || ' v' || l.version from public.content_settings c join public.narrative_libraries l on l.id = c.narrative_library_id)
     <> core ->> 'libraryLabel' then
    raise exception 'Reports now use a different narrative library from the one the test data was made with.';
  end if;

  core := replace(replace(replace(replace(core::text,
    core ->> 'adminPlaceholder', v_admin::text),
    '"ADMIN_EMAIL"', to_jsonb(v_admin_email)::text),
    '"ADMIN_NAME"', to_jsonb(v_admin_name)::text),
    'QUESTION_SET', v_qset::text)::jsonb;

  foreach t in array v_tables loop
    execute format('alter table public.%I disable trigger user', t);
  end loop;

  -- Logins (no password: nobody can sign in as these invented people).
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, invited_at,
    confirmation_token, recovery_token, email_change_token_new, email_change, last_sign_in_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at, is_sso_user, is_anonymous)
  select '00000000-0000-0000-0000-000000000000', x.id, 'authenticated', 'authenticated', x.email, '',
    x.email_confirmed_at, x.invited_at, '', '', '', '', x.last_sign_in_at,
    '{"provider": "email", "providers": ["email"]}', '{}', x.created_at, x.updated_at, false, false
  from jsonb_populate_recordset(null::auth.users, core -> 'users') as x;

  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  select x.id, x.user_id, x.provider_id, x.identity_data, x.provider, x.last_sign_in_at, x.created_at, x.updated_at
  from jsonb_populate_recordset(null::auth.identities, core -> 'identities') as x;

  insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
  select x.id, x.user_id, x.friendly_name, x.factor_type, x.status, x.created_at, x.updated_at, x.secret
  from jsonb_populate_recordset(null::auth.mfa_factors, core -> 'factors') as x;

  -- Everything else, table by table, in an order that satisfies the links between them.
  foreach t in array array['clients', 'cohorts', 'cohort_members', 'campaigns', 'app_users', 'coach_clients',
      'coach_sections', 'login_emails', 'assignments', 'domain_scores', 'email_outbox'] loop
    execute format('insert into public.%1$I select * from jsonb_populate_recordset(null::public.%1$I, $1)', t)
      using core -> 'tables' -> t;
  end loop;

  insert into public.answers (assignment_id, question_id, answer, answered_at)
  select x.assignment_id, q.id, x.answer, x.answered_at
  from jsonb_to_recordset(core -> 'answers') as x(assignment_id uuid, code text, answer smallint, answered_at timestamptz)
  join public.questions q on q.code = x.code and q.question_set_id = v_qset;
  get diagnostics n = row_count;
  if n <> jsonb_array_length(core -> 'answers') then
    raise exception 'Only % of % answers matched a question in the question set.', n, jsonb_array_length(core -> 'answers');
  end if;

  insert into public.report_releases (id, assignment_id, client_id, kind, pdf, pdf_sha256, snapshot,
    formula_version, library_version, template_version, released_by, released_at)
  select (p.body ->> 'release_id')::uuid, a.id, a.subject_client_id, a.kind, decode(p.body ->> 'pdf_base64', 'base64'),
    encode(sha256(decode(p.body ->> 'pdf_base64', 'base64')), 'hex'), p.body -> 'snapshot',
    p.body -> 'snapshot' ->> 'formulaVersion', coalesce(p.body -> 'snapshot' ->> 'libraryVersion', ''),
    btrim(p.body ->> 'template_version'), v_admin, (p.body ->> 'released_at')::timestamptz
  from test_data_load.parts p
  join public.assignments a on a.id = (p.body ->> 'assignment_id')::uuid
  where p.name like 'release-%';

  foreach t in array v_tables loop
    execute format('alter table public.%I enable trigger user', t);
  end loop;

  -- The checks submit_assessment makes: every question answered, and each
  -- domain's count, raw sum, display value and score range agree with the answers.
  if exists (
    select 1 from public.assignments a
    where a.id::text like '5eed%'
      and (select count(*) from public.answers x where x.assignment_id = a.id)
          <> (select count(*) from public.questions q where q.question_set_id = a.question_set_id)
  ) then
    raise exception 'An assessment is missing answers.';
  end if;
  if exists (
    select 1
    from (
      select ans.assignment_id, q.domain_id, count(*) as n,
             sum(case when q.reverse_scored then 6 - ans.answer else ans.answer end) as total
      from public.answers ans join public.questions q on q.id = ans.question_id
      where ans.assignment_id::text like '5eed%'
      group by ans.assignment_id, q.domain_id
    ) expected
    full join (
      select assignment_id, domain_id, question_count, raw_sum
      from public.domain_scores where assignment_id::text like '5eed%'
    ) saved on saved.assignment_id = expected.assignment_id and saved.domain_id = expected.domain_id
    where saved.domain_id is null or expected.domain_id is null
       or saved.question_count <> expected.n or saved.raw_sum <> expected.total
  ) then
    raise exception 'The scores do not match the answers.';
  end if;
  if exists (
    select 1 from public.domain_scores s
    where s.assignment_id::text like '5eed%'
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
    raise exception 'A stored display score or score range does not follow from its answers.';
  end if;

  -- The checks release_report makes: a complete report, a real PDF, and the
  -- report's scores and score ranges exactly the stored ones.
  if exists (
    select 1 from public.report_releases r
    where r.id::text like '5eed%'
      and (coalesce(r.snapshot ->> 'complete', '') <> 'true'
           or substring(r.pdf from 1 for 5) <> '\x255044462d'::bytea
           or r.library_version <> core ->> 'libraryLabel'
           or exists (
             select 1
             from (select s.domain_id, s.display_score, s.score_range from public.domain_scores s
                   where s.assignment_id = r.assignment_id and s.formula_version = r.formula_version) stored
             full join (
               select d ->> 'id' as domain_id, (d ->> 'displayScore')::numeric as display_score, (d ->> 'range')::smallint as score_range
               from jsonb_array_elements(r.snapshot -> 'sections') as sec, jsonb_array_elements(sec -> 'domains') as d
             ) shown on shown.domain_id = stored.domain_id
             where stored.domain_id is null or shown.domain_id is null
                or shown.display_score is distinct from stored.display_score
                or shown.score_range is distinct from stored.score_range))
  ) then
    raise exception 'A released report does not match its stored scores.';
  end if;

  -- Everything arrived.
  if (select count(*) from public.clients where id::text like '5eed%') <> jsonb_array_length(core -> 'tables' -> 'clients')
     or (select count(*) from public.report_releases where id::text like '5eed%') <> jsonb_array_length(core -> 'releases')
     or (select count(*) from public.email_outbox where id::text like '5eed%') <> jsonb_array_length(core -> 'tables' -> 'email_outbox')
     or (select count(*) from public.app_users where user_id::text like '5eed%') <> jsonb_array_length(core -> 'users') then
    raise exception 'Not every row arrived.';
  end if;
  if exists (select 1 from public.email_outbox where status = 'pending' and assignment_id::text like '5eed%') then
    raise exception 'An email was queued to be sent.';
  end if;
end;
$$;

-- The fetched parts are no longer needed.
drop schema test_data_load cascade;

commit;

select 'Test data loaded' as result,
  (select count(*) from public.clients where id::text like '5eed%') as clients,
  (select count(*) from public.cohorts where id::text like '5eed%') as cohorts,
  (select count(*) from public.assignments where id::text like '5eed%') as assessments,
  (select count(*) from public.report_releases where id::text like '5eed%') as released_reports,
  (select count(*) from public.email_outbox where id::text like '5eed%') as recorded_emails;
