-- Content tables: the sections, domains, questions and narratives that every
-- survey and report is built from. The rows themselves are loaded by the next
-- migration, which is generated from the files in content/.
--
-- Access: row-level security is on for every table with no policies yet, so
-- nothing can be read or changed through the app's public connection. Read
-- rules for each role are added with logins (build step 3).

-- The deploy check proved automatic migrations work; it is no longer needed.
drop table if exists public.deploy_check;

-- The four report sections, in report order.
create table public.sections (
  id text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null unique check (btrim(name) <> ''),
  position smallint not null unique check (position > 0)
);

-- The 17 domains. high_score_is_healthy records which end is healthy
-- (Neuroticism is the exception: a high score is one to watch).
create table public.domains (
  id text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null unique check (btrim(name) <> ''),
  section_id text not null references public.sections (id),
  position smallint not null unique check (position > 0),
  high_score_is_healthy boolean not null
);

-- A versioned set of questions. A cohort's pre and post surveys use the same
-- locked version. Once locked_at is set, the set and its questions can never
-- change; a rewrite becomes a new version.
create table public.question_sets (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  version integer not null check (version > 0),
  source text,
  locked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (name, version)
);

create table public.questions (
  id uuid primary key default gen_random_uuid(),
  question_set_id uuid not null references public.question_sets (id),
  -- Short code that stays the same across versions where the question does (q01, q02 ...).
  code text not null check (code ~ '^q[0-9]{2,}$'),
  domain_id text not null references public.domains (id),
  position smallint not null check (position > 0),
  text text not null check (btrim(text) <> ''),
  -- When true, the answer is flipped before scoring (1 becomes 5). All off today.
  reverse_scored boolean not null default false,
  unique (question_set_id, code),
  unique (question_set_id, position)
);

create index questions_domain_id_idx on public.questions (domain_id);

-- A versioned narrative library, such as Appendix 3 of Pinnacle Leadership
-- Frameworks v17.0. Delivered reports keep their own frozen copy of the text,
-- so a new library version never changes a report already released.
create table public.narrative_libraries (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  version text not null check (btrim(version) <> ''),
  source text,
  created_at timestamptz not null default now(),
  unique (name, version)
);

-- One narrative per library, domain and score range (1 = ≤20 ... 5 = >80).
create table public.narratives (
  library_id uuid not null references public.narrative_libraries (id),
  domain_id text not null references public.domains (id),
  score_range smallint not null check (score_range between 1 and 5),
  body text not null check (btrim(body) <> ''),
  primary key (library_id, domain_id, score_range)
);

create index narratives_domain_id_idx on public.narratives (domain_id);

-- Locking rules, enforced in the database so no screen or script can bypass them.

create function public.prevent_locked_question_set_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.locked_at is not null then
      raise exception 'Question set % version % is locked and cannot be deleted.', old.name, old.version;
    end if;
    return old;
  end if;
  if old.locked_at is not null then
    raise exception 'Question set % version % is locked and cannot be changed.', old.name, old.version;
  end if;
  return new;
end;
$$;

create trigger question_sets_lock
before update or delete on public.question_sets
for each row execute function public.prevent_locked_question_set_changes();

create function public.prevent_locked_question_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') and exists (
    select 1 from public.question_sets s
    where s.id = old.question_set_id and s.locked_at is not null
  ) then
    raise exception 'This question belongs to a locked question set and cannot be changed.';
  end if;
  if tg_op in ('INSERT', 'UPDATE') and exists (
    select 1 from public.question_sets s
    where s.id = new.question_set_id and s.locked_at is not null
  ) then
    raise exception 'Questions cannot be added to or moved into a locked question set.';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger questions_lock
before insert or update or delete on public.questions
for each row execute function public.prevent_locked_question_changes();

-- Row-level security on, no policies yet (see the note at the top).
alter table public.sections enable row level security;
alter table public.domains enable row level security;
alter table public.question_sets enable row level security;
alter table public.questions enable row level security;
alter table public.narrative_libraries enable row level security;
alter table public.narratives enable row level security;
