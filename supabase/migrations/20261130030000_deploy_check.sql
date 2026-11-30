-- Deploy check: proves that Supabase applies database changes automatically
-- when the main branch changes. It creates one tiny table holding one row.
-- If this table appears in the Supabase Table Editor after the merge, automatic
-- deploys work. A later migration removes it.

create table public.deploy_check (
  id integer primary key,
  note text not null,
  applied_at timestamptz not null default now()
);

-- Row-level security on, with no policies: nobody can read or change this
-- table through the app's public connection. The dashboard still shows it.
alter table public.deploy_check enable row level security;

insert into public.deploy_check (id, note)
values (1, 'Automatic migrations from GitHub main are working.');
