-- Step 1 of loading the test data: the database fetches the prepared parts
-- (the table rows, and each released report with its PDF) from this
-- branch's Deploy Preview, where the real scoring and report code builds
-- them. Run in the Supabase SQL editor with BASE_URL and KEY filled in
-- (the key is a one-time value, never saved in the repo), FROM and TO set
-- to a few parts at a time: part 0 is the table rows, 1 to 36 the reports.
-- Then run load.sql. See README.md.

create extension if not exists http with schema extensions;
create schema if not exists test_data_load;
create table if not exists test_data_load.parts (name text primary key, body jsonb not null);
revoke all on schema test_data_load from public, anon, authenticated, service_role;

select extensions.http_set_curlopt('CURLOPT_TIMEOUT', '60');

insert into test_data_load.parts (name, body)
select p.name, r.content::jsonb
from (
  select case when i = 0 then 'core' else 'release-' || i end as name
  from generate_series(FROM, TO) as i
) p
cross join lateral extensions.http_get('BASE_URL/test-data/' || p.name || '?key=KEY') as r
where r.status = 200
on conflict (name) do update set body = excluded.body;

select count(*) filter (where name = 'core') as core_fetched,
       count(*) filter (where name like 'release-%') as reports_fetched
from test_data_load.parts;
