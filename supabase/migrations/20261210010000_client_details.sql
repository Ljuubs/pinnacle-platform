-- Client details (Mike, 6 Dec 2026): a client's name, email and phone,
-- entered and changed by hand on the client page.
--
-- The client record is the centre of the platform, so these details are
-- built to be filled later by connected systems (a CRM, booking, invoicing)
-- as well as by hand: every change is recorded with the value it replaced,
-- who or what made it, and its source ("entered by hand" today). Nothing in
-- the history is ever changed or removed, except with a client profile an
-- Admin deletes because it was made by mistake.
--
-- Who sees what: Admins see and change everything. Coaches and therapists
-- see the details of the clients assigned to them, and change nothing.
-- Clients do not see this yet. All changes go through update_client_details;
-- no login can write to these tables directly.

create table public.client_details (
  client_id uuid primary key references public.clients (id) on delete cascade,
  email text check (
    email is null or (email = lower(btrim(email)) and length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')
  ),
  phone text check (
    phone is null or (phone = btrim(phone) and phone ~ '^\+?[0-9][0-9 ().-]{4,29}$')
  ),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);

create table public.client_detail_changes (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients (id) on delete cascade,
  field text not null check (field in ('name', 'email', 'phone')),
  old_value text,
  new_value text,
  -- 'manual' today; a connected system will record its own name here.
  source text not null default 'manual' check (btrim(source) <> ''),
  changed_by uuid references auth.users (id) on delete set null,
  changed_by_name text,
  changed_at timestamptz not null default now()
);

create index client_detail_changes_client_idx on public.client_detail_changes (client_id, changed_at desc);

alter table public.client_details enable row level security;
alter table public.client_detail_changes enable row level security;

create policy "team sees allowed client details" on public.client_details for select to authenticated
  using (public.is_admin() or public.coach_has_client(client_id));
create policy "admins see detail history" on public.client_detail_changes for select to authenticated
  using (public.is_admin());

revoke all on public.client_details, public.client_detail_changes from public, anon, authenticated, service_role;
grant select on public.client_details, public.client_detail_changes to authenticated;

-- Changes a client's name, email and phone together. A blank email or phone
-- clears it. The new name is also used by the client's login (the greeting
-- in emails), and by a login prepared or removed for this client.
create function public.update_client_details(p_client_id uuid, p_name text, p_email text, p_phone text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
  old_name text;
  old_email text;
  old_phone text;
  by_name text := (select display_name from public.app_users where user_id = auth.uid());
begin
  if not public.is_admin() then
    raise exception 'Only an Admin can change a client''s details.';
  end if;
  if v_name = '' then
    raise exception 'Please give the client''s name.';
  end if;
  if length(v_name) > 200 then
    raise exception 'That name is too long.';
  end if;
  if v_email is not null and (length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    raise exception 'That email address does not look right.';
  end if;
  if v_phone is not null and v_phone !~ '^\+?[0-9][0-9 ().-]{4,29}$' then
    raise exception 'Please give the phone number in digits, starting with + and the country code if outside your own country.';
  end if;

  select display_name into old_name from public.clients where id = p_client_id for update;
  if not found then
    raise exception 'There is no such client.';
  end if;
  select email, phone into old_email, old_phone from public.client_details where client_id = p_client_id;

  if v_name is distinct from old_name then
    update public.clients set display_name = v_name where id = p_client_id;
    update public.app_users set display_name = v_name where client_id = p_client_id;
    update public.removed_access set display_name = v_name where client_id = p_client_id;
    update public.account_invites set display_name = v_name where client_id = p_client_id;
    insert into public.client_detail_changes (client_id, field, old_value, new_value, changed_by, changed_by_name)
    values (p_client_id, 'name', old_name, v_name, auth.uid(), by_name);
  end if;
  if v_email is distinct from old_email then
    insert into public.client_detail_changes (client_id, field, old_value, new_value, changed_by, changed_by_name)
    values (p_client_id, 'email', old_email, v_email, auth.uid(), by_name);
  end if;
  if v_phone is distinct from old_phone then
    insert into public.client_detail_changes (client_id, field, old_value, new_value, changed_by, changed_by_name)
    values (p_client_id, 'phone', old_phone, v_phone, auth.uid(), by_name);
  end if;

  if v_email is distinct from old_email or v_phone is distinct from old_phone then
    insert into public.client_details (client_id, email, phone, updated_at, updated_by)
    values (p_client_id, v_email, v_phone, now(), auth.uid())
    on conflict (client_id) do update
      set email = excluded.email, phone = excluded.phone, updated_at = excluded.updated_at, updated_by = excluded.updated_by;
  end if;
end;
$$;

revoke execute on function public.update_client_details(uuid, text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.update_client_details(uuid, text, text, text) to authenticated;
