-- Sending to chosen clients, and live question sets (Mike, 6 Dec 2026).
--
-- 1. A question set goes live when an Admin makes it live (publish), not
--    when a campaign first uses it. Only live (locked) sets can be used by a
--    campaign, so an unfinished draft can never be sent or locked by mistake.
-- 2. Setting up a campaign sends nothing. An Admin ticks clients and sends:
--    a client who has not had it is sent it; a client who has it but has not
--    submitted gets the reminder email instead (at most one a day, as
--    before); a client who has submitted is left alone.

-- 1. Make a draft question set live. Locking is otherwise refused to logins;
-- the completeness rule (every domain has a question) still applies.
create function public.publish_question_set(p_set uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'Only an Admin can make a question set live.';
  end if;
  update public.question_sets set locked_at = now() where id = p_set and locked_at is null;
  if not found and not exists (select 1 from public.question_sets where id = p_set) then
    raise exception 'No such question set.';
  end if;
end;
$$;

revoke execute on function public.publish_question_set(uuid) from public, anon, service_role;
grant execute on function public.publish_question_set(uuid) to authenticated;

-- A campaign may only use a live question set. Runs before the older
-- prepare_campaign trigger (triggers run in name order).
create function public.require_live_question_set()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.question_sets where id = new.question_set_id and locked_at is not null) then
    raise exception 'This question set is still a draft. Make it live on the Assessment content page first.';
  end if;
  return new;
end;
$$;

revoke execute on function public.require_live_question_set() from public, anon, authenticated, service_role;

create trigger campaigns_a_require_live
before insert on public.campaigns
for each row execute function public.require_live_question_set();

-- 2. Send a campaign to the chosen members of its cohort. Runs as the caller,
-- so the assessments rule (Admins only) applies as before. Returns how many
-- were sent it, reminded, and left alone (already submitted, reminded in the
-- last day, or no login to email).
create function public.send_campaign_to(p_campaign_id uuid, p_client_ids uuid[])
returns table (sent integer, reminded integer, skipped integer)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  k public.campaigns;
  member uuid;
  existing public.assignments;
begin
  sent := 0; reminded := 0; skipped := 0;
  if not coalesce(public.is_admin(), false) then
    raise exception 'Only an Admin can send a campaign.';
  end if;
  select * into k from public.campaigns where id = p_campaign_id;
  if not found then
    raise exception 'No such campaign.';
  end if;
  for member in
    select m.client_id from public.cohort_members m
    where m.cohort_id = k.cohort_id and m.client_id = any (p_client_ids)
  loop
    select * into existing from public.assignments a
    where a.campaign_id = k.id and a.subject_client_id = member and a.respondent_client_id = member;
    if not found then
      insert into public.assignments (subject_client_id, respondent_client_id, question_set_id, kind, campaign_id)
      values (member, member, k.question_set_id, k.kind, k.id);
      sent := sent + 1;
    elsif existing.completed_at is not null then
      skipped := skipped + 1;
    else
      begin
        perform public.send_reminder(existing.id);
        reminded := reminded + 1;
      exception when others then
        skipped := skipped + 1;
      end;
    end if;
  end loop;
  return next;
end;
$$;

revoke execute on function public.send_campaign_to(uuid, uuid[]) from public, anon, service_role;
grant execute on function public.send_campaign_to(uuid, uuid[]) to authenticated;
