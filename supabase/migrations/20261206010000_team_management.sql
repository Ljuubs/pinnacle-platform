-- Team management (build step 10).
--
-- Admins can now, from the app:
--   - see every login with its state (invited, active, removed), whether it
--     has two-factor login, and when it last signed in;
--   - move a team member between Admin and Coach / therapist;
--   - remove someone's access, and give it back;
--   - reset a lost two-factor login (the person sets up a new authenticator
--     at their next sign-in);
--   - send a login invitation or a password-reset link by email.
-- Anyone signed out can also ask for a password-reset link for their own
-- address, a few times an hour at most.
--
-- Every rule is enforced here, in the database, as the signed-in Admin
-- (two-factor passed): the app's secret key is still not used for any of
-- it. The only new thing the secret key may do is run the single
-- self-service password-reset functions and the invitation check below; it
-- still has no table rights.
--
-- Safety rules:
--   - an Admin never changes, removes or resets their own login here, so
--     there is always at least one Admin (the one doing the changing), and
--     no one can lock themselves out by a slip;
--   - client logins stay client logins (each belongs to one client record);
--     team logins move only between Admin and Coach / therapist;
--   - removing access keeps the login and its history: the access level is
--     set aside (so the login sees nothing, as any login with no access
--     level), every session ends at once, and Supabase refuses its sign-in.

-- A login token lasts up to an hour, and the database used to trust it for
-- that long. Now it also checks that the token's session still exists, so
-- when a session is ended (access removed, two-factor reset) the login loses
-- all access at once, not when its token runs out. Otherwise as before.
create or replace function public.my_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    -- The team must have passed two-factor login in this session.
    when u.role in ('admin', 'coach') and coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' then null
    -- A client who switched two-factor on must have used it.
    when u.role = 'client' and coalesce(auth.jwt() ->> 'aal', '') <> 'aal2'
      and exists (select 1 from auth.mfa_factors f where f.user_id = u.user_id and f.status::text = 'verified') then null
    else u.role
  end
  from public.app_users u
  where u.user_id = auth.uid()
    and exists (
      select 1 from auth.sessions s
      where s.user_id = u.user_id and s.id::text = coalesce(auth.jwt() ->> 'session_id', '')
    );
$$;

-- Whether the caller's session still exists, so the app can send someone
-- whose session was ended back to the sign-in page straight away.
create function public.session_is_current()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from auth.sessions s
    where s.user_id = auth.uid() and s.id::text = coalesce(auth.jwt() ->> 'session_id', '')
  );
$$;

revoke execute on function public.session_is_current() from public, anon;
grant execute on function public.session_is_current() to authenticated;

-- Logins whose access an Admin has removed. The row in app_users moves here,
-- and moves back if access is given back.
create table public.removed_access (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('admin', 'coach', 'client')),
  display_name text not null,
  client_id uuid references public.clients (id),
  removed_by uuid references auth.users (id) on delete set null,
  removed_at timestamptz not null default now()
);

-- Login emails: invitations to set a password, and password-reset links.
-- The link itself is never stored (it is a key to the login); this is the
-- record that one was asked for and what happened to it.
create table public.login_emails (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('login_invitation', 'password_reset')),
  to_email text not null,
  to_user_id uuid references auth.users (id) on delete set null,
  -- The Admin who asked; empty when the person asked for a reset themselves.
  requested_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  status text not null default 'requested' check (status in ('requested', 'sent', 'held', 'failed', 'not_sent')),
  note text
);

create index login_emails_recent_idx on public.login_emails (to_email, created_at);

alter table public.removed_access enable row level security;
alter table public.login_emails enable row level security;

create policy "admins see removed access" on public.removed_access for select to authenticated using (public.is_admin());
create policy "admins see login emails" on public.login_emails for select to authenticated using (public.is_admin());

revoke all on public.removed_access, public.login_emails from anon, authenticated, service_role;
grant select on public.removed_access, public.login_emails to authenticated;

-- Checks shared by the functions below: the caller is an Admin (two-factor
-- passed), and the login is someone else's.
create function public.check_admin_acting_on(p_user_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only an Admin can manage logins.';
  end if;
  if p_user_id is null or p_user_id = auth.uid() then
    raise exception 'You cannot change your own login here. Ask another Admin.';
  end if;
end;
$$;

-- Ends every session of a login at once (it must sign in again).
create function public.end_sessions(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from auth.sessions where user_id = p_user_id;
end;
$$;

-- Every login, for the Admins' team page.
create function public.team_logins()
returns table (
  user_id uuid,
  email text,
  display_name text,
  role text,
  client_id uuid,
  state text,
  two_factor boolean,
  invited_at timestamptz,
  last_sign_in_at timestamptz,
  removed_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only an Admin can manage logins.';
  end if;
  return query
  with access as (
    select a.user_id, a.display_name, a.role, a.client_id, null::timestamptz as removed_at from public.app_users a
    union all
    select r.user_id, r.display_name, r.role, r.client_id, r.removed_at from public.removed_access r
  )
  select
    x.user_id,
    u.email::text,
    x.display_name,
    x.role,
    x.client_id,
    case
      when x.removed_at is not null then 'removed'
      -- Supabase confirms the address when the invitation link is first used.
      when u.email_confirmed_at is null then 'invited'
      else 'active'
    end,
    exists (select 1 from auth.mfa_factors f where f.user_id = x.user_id and f.status::text = 'verified'),
    u.invited_at,
    u.last_sign_in_at,
    x.removed_at
  from access x
  join auth.users u on u.id = x.user_id
  order by x.display_name;
end;
$$;

-- Moves a team member between Admin and Coach / therapist. Their client
-- assignments end either way: an Admin sees everyone, and a new coach starts
-- with no clients, as every coach does.
create function public.set_access_level(p_user_id uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_role_ text;
begin
  perform public.check_admin_acting_on(p_user_id);
  if p_role not in ('admin', 'coach') then
    raise exception 'A team member is either an Admin or a coach / therapist.';
  end if;
  select role into current_role_ from public.app_users where user_id = p_user_id for update;
  if not found then
    raise exception 'No such login, or its access has been removed.';
  end if;
  if current_role_ = 'client' then
    raise exception 'A client login stays a client login.';
  end if;
  if current_role_ = p_role then
    return;
  end if;
  delete from public.coach_clients where coach_user_id = p_user_id;
  update public.app_users set role = p_role where user_id = p_user_id;
end;
$$;

-- Removes someone's access: the login sees nothing, its sessions end, and
-- Supabase refuses its sign-in. The login and everything it did are kept.
create function public.remove_access(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.app_users;
begin
  perform public.check_admin_acting_on(p_user_id);
  select * into a from public.app_users where user_id = p_user_id for update;
  if not found then
    raise exception 'No such login, or its access has already been removed.';
  end if;
  insert into public.removed_access (user_id, role, display_name, client_id, removed_by)
  values (a.user_id, a.role, a.display_name, a.client_id, auth.uid());
  -- Coach assignments and opened sections end with it (they cascade).
  delete from public.app_users where user_id = p_user_id;
  -- A date far ahead, rather than 'infinity', which Supabase Auth cannot read.
  update auth.users set banned_until = now() + interval '100 years' where id = p_user_id;
  delete from public.login_invitations where user_id = p_user_id;
  perform public.end_sessions(p_user_id);
end;
$$;

-- Gives access back, at the level it had. A coach starts again with no
-- clients assigned.
create function public.restore_access(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.removed_access;
begin
  perform public.check_admin_acting_on(p_user_id);
  select * into r from public.removed_access where user_id = p_user_id for update;
  if not found then
    raise exception 'This login has not had its access removed.';
  end if;
  if r.client_id is not null and exists (select 1 from public.app_users where client_id = r.client_id) then
    raise exception 'This client already has another login.';
  end if;
  insert into public.app_users (user_id, role, display_name, client_id)
  values (r.user_id, r.role, r.display_name, r.client_id);
  delete from public.removed_access where user_id = p_user_id;
  update auth.users set banned_until = null where id = p_user_id;
end;
$$;

-- Resets a lost two-factor login: the authenticator is forgotten and every
-- session ends. A team member then sets up a new authenticator at their next
-- sign-in (they cannot reach anything until they do); a client simply signs
-- in with their password, as before they switched two-factor on.
create function public.reset_two_factor(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.check_admin_acting_on(p_user_id);
  if not exists (select 1 from public.app_users where user_id = p_user_id)
     and not exists (select 1 from public.removed_access where user_id = p_user_id) then
    raise exception 'No such login.';
  end if;
  delete from auth.mfa_factors where user_id = p_user_id;
  perform public.end_sessions(p_user_id);
end;
$$;

-- Records that a login email is about to be sent, and says to whom.
--
-- Called by an Admin (signed in, two-factor passed) for an invitation or a
-- reset link for someone else's login; or, for a self-service password
-- reset, by the server's secret key (service_role), which may run this one
-- function and nothing else. Self-service is limited to 3 requests an hour
-- per address and 30 an hour in all, and is refused for addresses with no
-- login or whose access was removed; the visitor is never told which, so the
-- form cannot be used to find out who has a login.
--
-- Returns the new record's id and the login it is for, or no row when
-- nothing should be sent.
create function public.request_login_email(p_kind text, p_email text)
returns table (id uuid, user_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_user uuid;
  v_id uuid;
  self_service boolean := coalesce(auth.jwt() ->> 'role', '') = 'service_role';
begin
  if p_kind not in ('login_invitation', 'password_reset') then
    raise exception 'Unknown kind of login email.';
  end if;
  if self_service then
    if p_kind <> 'password_reset' then
      raise exception 'Only a password reset can be asked for without signing in.';
    end if;
    if (select count(*) from public.login_emails e
        where e.to_email = v_email and e.requested_by is null and e.created_at > now() - interval '1 hour') >= 3
       or (select count(*) from public.login_emails e
           where e.requested_by is null and e.created_at > now() - interval '1 hour') >= 30 then
      return;
    end if;
    select u.id into v_user from auth.users u
    join public.app_users a on a.user_id = u.id
    where lower(u.email) = v_email;
    insert into public.login_emails (kind, to_email, to_user_id, requested_by, status, note)
    values (p_kind, v_email, v_user, null,
            case when v_user is null then 'not_sent' else 'requested' end,
            case when v_user is null then 'Asked for on the sign-in page; no active login has this address.' end)
    returning login_emails.id into v_id;
    if v_user is null then
      return;
    end if;
  else
    if not public.is_admin() then
      raise exception 'Only an Admin can manage logins.';
    end if;
    select u.id into v_user from auth.users u where lower(u.email) = v_email;
    if v_user is null then
      raise exception 'No login has this email address.';
    end if;
    perform public.check_admin_acting_on(v_user);
    if not exists (select 1 from public.app_users a where a.user_id = v_user) then
      raise exception 'This login has no access at the moment. Give its access back first.';
    end if;
    if (select count(*) from public.login_emails e
        where e.to_email = v_email and e.created_at > now() - interval '1 hour') >= 10 then
      raise exception 'Several emails have gone to this address in the last hour. Please wait a little.';
    end if;
    insert into public.login_emails (kind, to_email, to_user_id, requested_by)
    values (p_kind, v_email, v_user, auth.uid())
    returning login_emails.id into v_id;
  end if;
  return query select v_id, v_user;
end;
$$;

-- Records what happened to a login email. An Admin may finish their own;
-- the secret key may finish self-service ones. Only while it is fresh.
create function public.finish_login_email(p_id uuid, p_status text, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_status not in ('sent', 'held', 'failed', 'not_sent') then
    raise exception 'Unknown result.';
  end if;
  update public.login_emails e
  set status = p_status, note = p_note
  where e.id = p_id
    and e.status = 'requested'
    and e.created_at > now() - interval '15 minutes'
    and (
      (coalesce(auth.jwt() ->> 'role', '') = 'service_role' and e.requested_by is null)
      or (public.is_admin() and e.requested_by = auth.uid())
    );
end;
$$;

-- Invitations. Supabase's own email links always run out (one hour by
-- default), and an invitation should not (Mike, 3 Dec 2026): it is for
-- someone who has never signed in. So an invitation link carries our own
-- random key, which never expires. Only its fingerprint (a SHA-256 hash) is
-- kept here, so the database never holds a working link. The key works
-- until the person has chosen a password, the invitation is sent again (the
-- newer link replaces it) or their access is removed. When they open it,
-- the server checks the key here and only then asks Supabase for a fresh
-- one-time link, used at once.
create table public.login_invitations (
  user_id uuid primary key references auth.users (id) on delete cascade,
  key_hash text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.login_invitations enable row level security;
revoke all on public.login_invitations from anon, authenticated, service_role;

-- An Admin records a new invitation key for a login that has not chosen a
-- password yet. Any earlier invitation for it stops working.
create function public.set_invitation_key(p_user_id uuid, p_key_hash text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.check_admin_acting_on(p_user_id);
  if not exists (select 1 from public.app_users where user_id = p_user_id) then
    raise exception 'This login has no access at the moment. Give its access back first.';
  end if;
  if exists (select 1 from auth.users where id = p_user_id and email_confirmed_at is not null) then
    raise exception 'They have already chosen a password. Send a password-reset link instead.';
  end if;
  insert into public.login_invitations (user_id, key_hash, created_by)
  values (p_user_id, p_key_hash, auth.uid())
  on conflict (user_id) do update set key_hash = excluded.key_hash, created_by = excluded.created_by, created_at = now();
end;
$$;

-- The server (secret key) checks an invitation key someone has opened.
-- Returns the login's email address while the invitation is still good;
-- nothing otherwise.
create function public.open_invitation(p_key_hash text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select u.email::text
  from public.login_invitations i
  join auth.users u on u.id = i.user_id
  join public.app_users a on a.user_id = i.user_id
  where i.key_hash = p_key_hash and u.email_confirmed_at is null;
$$;

revoke execute on function public.set_invitation_key(uuid, text), public.open_invitation(text) from public, anon, authenticated, service_role;
grant execute on function public.set_invitation_key(uuid, text) to authenticated;
grant execute on function public.open_invitation(text) to service_role;

-- Who may run what. Signed-out visitors: nothing. Signed-in users: the
-- Admin functions (each checks for an Admin itself). The secret key: only
-- the two login-email functions, for self-service resets.
revoke execute on function public.check_admin_acting_on(uuid), public.end_sessions(uuid), public.team_logins(),
  public.set_access_level(uuid, text), public.remove_access(uuid), public.restore_access(uuid),
  public.reset_two_factor(uuid), public.request_login_email(text, text), public.finish_login_email(uuid, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.team_logins(), public.set_access_level(uuid, text), public.remove_access(uuid),
  public.restore_access(uuid), public.reset_two_factor(uuid), public.request_login_email(text, text),
  public.finish_login_email(uuid, text, text)
  to authenticated;
grant execute on function public.request_login_email(text, text), public.finish_login_email(uuid, text, text) to service_role;
