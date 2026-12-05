-- Narratives can be edited at any time (Mike, 3 Dec 2026).
--
-- Before: a published library never changed; changing wording meant making
-- a draft and publishing it as a new version. Now an Admin may change the
-- wording of any narrative, published or not. A change to the library in
-- use applies to every report not yet released. Released reports are frozen
-- copies (released_reports), so they never change.
--
-- What still never happens to a published library: narratives added or
-- removed, a narrative moved to another domain or score range, the library
-- renamed or deleted. Every change to a narrative's wording is recorded with
-- the previous wording, who changed it and when (narrative_changes).

create or replace function public.prevent_published_narrative_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and exists (
    select 1 from public.narrative_libraries l where l.id = old.library_id and l.published_at is not null
  ) then
    raise exception 'This narrative belongs to a published library and cannot be removed.';
  end if;
  if tg_op = 'INSERT' and exists (
    select 1 from public.narrative_libraries l where l.id = new.library_id and l.published_at is not null
  ) then
    raise exception 'Narratives cannot be added to a published library.';
  end if;
  if tg_op = 'UPDATE' and (new.library_id, new.domain_id, new.score_range) is distinct from (old.library_id, old.domain_id, old.score_range) then
    raise exception 'A narrative stays with its library, domain and score range.';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create table public.narrative_changes (
  id bigint generated always as identity primary key,
  library_id uuid not null references public.narrative_libraries (id),
  domain_id text not null references public.domains (id),
  score_range smallint not null check (score_range between 1 and 5),
  previous_body text not null,
  changed_by uuid references auth.users (id) on delete set null,
  changed_by_name text,
  changed_at timestamptz not null default now()
);

create index narrative_changes_narrative_idx on public.narrative_changes (library_id, domain_id, score_range, changed_at desc);

create function public.record_narrative_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.body is distinct from old.body then
    insert into public.narrative_changes (library_id, domain_id, score_range, previous_body, changed_by, changed_by_name)
    values (old.library_id, old.domain_id, old.score_range, old.body, auth.uid(),
            (select display_name from public.app_users where user_id = auth.uid()));
  end if;
  return new;
end;
$$;

create trigger narratives_record_change
after update on public.narratives
for each row execute function public.record_narrative_change();

revoke execute on function public.record_narrative_change() from public, anon, authenticated;

-- Only Admins read the record; nobody writes it except the trigger above.
alter table public.narrative_changes enable row level security;
create policy "admins read narrative changes" on public.narrative_changes for select to authenticated
  using (public.is_admin());
revoke all on public.narrative_changes from anon, authenticated, service_role;
grant select on public.narrative_changes to authenticated;

-- The update policy name said "draft"; it now covers every library.
alter policy "admins edit draft narratives" on public.narratives rename to "admins edit narratives";
