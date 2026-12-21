-- Migration 0013: Configurable Round 1 and Round 2 vote counts per user
--
-- Adds two per-session columns:
--   * sessions.round1_votes_per_user (1..50, default 3)
--   * sessions.round2_votes_per_user (1..100, default 10)
--
-- Updates:
--   * round2_votes.weight CHECK constraint widened from 1..10 to 1..100 so
--     voters can stack votes when round2_votes_per_user > 10.
--   * enforce_round1_cap() / enforce_round2_cap() triggers read limits from
--     public.sessions instead of hardcoding 3 / 10.
--   * submit_round1_ballot() RPC reads round1_votes_per_user from sessions.
--   * get_public_session() returns both counts so the logged-out landing page
--     can display accurate instructions.

-- 1. Add configurable columns to public.sessions
alter table public.sessions
  add column if not exists round1_votes_per_user int not null default 3,
  add column if not exists round2_votes_per_user int not null default 10;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'sessions_round1_votes_per_user_range'
      and conrelid = 'public.sessions'::regclass
  ) then
    alter table public.sessions
      add constraint sessions_round1_votes_per_user_range
        check (round1_votes_per_user between 1 and 50);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'sessions_round2_votes_per_user_range'
      and conrelid = 'public.sessions'::regclass
  ) then
    alter table public.sessions
      add constraint sessions_round2_votes_per_user_range
        check (round2_votes_per_user between 1 and 100);
  end if;
end$$;

-- 2. Widen round2_votes.weight check constraint from 1..10 to 1..100
do $$
declare
  v_conname text;
begin
  for v_conname in
    select c.conname
      from pg_constraint c
     where c.conrelid = 'public.round2_votes'::regclass
       and c.contype = 'c'
       and pg_get_constraintdef(c.oid) ilike '%weight%'
  loop
    execute format('alter table public.round2_votes drop constraint %I', v_conname);
  end loop;

  alter table public.round2_votes
    add constraint round2_votes_weight_range
      check (weight between 1 and 100);
end$$;

-- 3. Dynamic Round 1 cap trigger
create or replace function public.enforce_round1_cap()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
declare
  active_phase public.session_phase;
  max_picks    int;
  ballot_count int;
begin
  select phase, round1_votes_per_user
    into active_phase, max_picks
    from public.sessions
   where id = NEW.session_id;

  if active_phase is null then
    raise exception 'Unknown session %', NEW.session_id;
  end if;
  if active_phase <> 'round1' then
    raise exception 'Round 1 voting is not open (phase=%).', active_phase
      using errcode = 'check_violation';
  end if;

  if TG_OP = 'INSERT' then
    select count(*) into ballot_count
      from public.round1_votes
     where user_id = NEW.user_id and session_id = NEW.session_id;
    if ballot_count >= max_picks then
      raise exception 'Round 1 ballot limit reached (max % %).',
        max_picks,
        case when max_picks = 1 then 'topic' else 'topics' end
        using errcode = 'check_violation';
    end if;
  end if;

  return NEW;
end;
$$;

-- 4. Dynamic Round 2 cap trigger (remains SECURITY DEFINER for survivor check)
create or replace function public.enforce_round2_cap()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  active_phase public.session_phase;
  max_votes    int;
  total_weight int;
begin
  select phase, round2_votes_per_user
    into active_phase, max_votes
    from public.sessions
   where id = NEW.session_id;

  if active_phase is null then
    raise exception 'Unknown session %', NEW.session_id;
  end if;
  if active_phase <> 'round2' then
    raise exception 'Round 2 voting is not open (phase=%).', active_phase
      using errcode = 'check_violation';
  end if;

  select coalesce(sum(weight), 0) into total_weight
    from public.round2_votes
   where user_id = NEW.user_id
     and session_id = NEW.session_id
     and topic_id <> NEW.topic_id;

  if total_weight + NEW.weight > max_votes then
    raise exception 'Round 2 total weight would exceed % (have %, adding %).',
      max_votes, total_weight, NEW.weight
      using errcode = 'check_violation';
  end if;

  if not exists (
    select 1
      from public.round1_votes r
     where r.topic_id = NEW.topic_id
       and r.session_id = NEW.session_id
  ) then
    raise exception 'Topic is not a round-1 survivor and cannot receive round-2 votes.'
      using errcode = 'check_violation';
  end if;

  return NEW;
end;
$$;

-- 5. Dynamic submit_round1_ballot RPC
create or replace function public.submit_round1_ballot(
  p_session_id      uuid,
  p_topic_ids       uuid[],
  p_user_topic_text text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id            uuid := (select auth.uid());
  v_phase              public.session_phase;
  v_required_picks     int;
  v_normalized         text;
  v_existing_topic_id  uuid;
  v_user_topic_id      uuid;
  v_other_voters       int;
  v_dup_other          uuid;
  v_user_email         text;
  v_user_name          text;
  v_combined_ids       uuid[];
  v_distinct_ids       uuid[];
  v_invalid_count      int;
begin
  if v_user_id is null then
    raise exception 'Please sign in.' using errcode = '28000';
  end if;

  select s.phase, s.round1_votes_per_user
    into v_phase, v_required_picks
    from public.sessions s
   where s.id = p_session_id;

  if v_phase is null then
    raise exception 'Session not found.' using errcode = 'P0002';
  end if;
  if v_phase <> 'round1' then
    raise exception 'Round 1 voting is not open (phase=%).', v_phase
      using errcode = 'check_violation';
  end if;

  if p_user_topic_text is not null then
    p_user_topic_text := btrim(p_user_topic_text);
    if length(p_user_topic_text) = 0 then
      p_user_topic_text := null;
    elsif length(p_user_topic_text) > 500 then
      raise exception 'Suggested topic is too long (max 500 characters).'
        using errcode = 'check_violation';
    end if;
  end if;

  select t.id into v_existing_topic_id
    from public.topics t
   where t.session_id = p_session_id
     and t.submitted_by = v_user_id
     and t.removed = false
   limit 1;

  if p_user_topic_text is not null then
    v_normalized := btrim(
      regexp_replace(
        regexp_replace(lower(p_user_topic_text), '\s+', ' ', 'g'),
        '[^[:alnum:] ]+', '', 'g'
      )
    );
    if length(v_normalized) = 0 then
      raise exception 'Suggested topic is empty after normalization.'
        using errcode = 'check_violation';
    end if;

    select t.id into v_dup_other
      from public.topics t
     where t.session_id = p_session_id
       and t.removed = false
       and t.normalized_text = v_normalized
       and (v_existing_topic_id is null or t.id <> v_existing_topic_id)
     limit 1;
    if v_dup_other is not null then
      raise exception 'That topic already exists in this round. Pick it from the list instead.'
        using errcode = 'unique_violation';
    end if;

    select au.email,
           coalesce(
             nullif(btrim(au.raw_user_meta_data->>'full_name'), ''),
             nullif(btrim(au.raw_user_meta_data->>'name'), ''),
             split_part(au.email, '@', 1)
           )
      into v_user_email, v_user_name
      from auth.users au
     where au.id = v_user_id;

    if v_existing_topic_id is null then
      insert into public.topics (session_id, topic_text, normalized_text, submitter, submitted_by)
      values (p_session_id, p_user_topic_text, v_normalized, coalesce(v_user_name, ''), v_user_id)
      returning id into v_user_topic_id;
    else
      update public.topics
         set topic_text      = p_user_topic_text,
             normalized_text = v_normalized
       where id = v_existing_topic_id;
      v_user_topic_id := v_existing_topic_id;
    end if;
  else
    if v_existing_topic_id is not null then
      select count(*) into v_other_voters
        from public.round1_votes r
       where r.topic_id = v_existing_topic_id
         and r.user_id  <> v_user_id;
      if v_other_voters = 0 then
        delete from public.topics where id = v_existing_topic_id;
      end if;
    end if;
    v_user_topic_id := null;
  end if;

  v_combined_ids := coalesce(p_topic_ids, array[]::uuid[]);
  if v_user_topic_id is not null then
    v_combined_ids := array_append(v_combined_ids, v_user_topic_id);
  end if;

  select array_agg(distinct e) into v_distinct_ids from unnest(v_combined_ids) e;
  if v_distinct_ids is null or array_length(v_distinct_ids, 1) <> v_required_picks then
    raise exception 'Round 1 ballot must contain exactly % distinct % (got %).',
      v_required_picks,
      case when v_required_picks = 1 then 'topic' else 'topics' end,
      coalesce(array_length(v_distinct_ids, 1), 0)
      using errcode = 'check_violation';
  end if;

  select count(*) into v_invalid_count
    from unnest(v_distinct_ids) tid
   where not exists (
     select 1 from public.topics t
      where t.id = tid and t.session_id = p_session_id and t.removed = false
   );
  if v_invalid_count > 0 then
    raise exception 'One or more selected topics are invalid for this session.'
      using errcode = 'check_violation';
  end if;

  delete from public.round1_votes
   where user_id = v_user_id and session_id = p_session_id;

  insert into public.round1_votes (user_id, topic_id, session_id)
  select v_user_id, t, p_session_id from unnest(v_distinct_ids) t;
end;
$$;

revoke all on function public.submit_round1_ballot(uuid, uuid[], text) from public;
grant execute on function public.submit_round1_ballot(uuid, uuid[], text) to authenticated;

-- 6. Extend get_public_session() to include configurable vote counts
drop function if exists public.get_public_session();

create or replace function public.get_public_session()
returns table (
  id                    uuid,
  name                  text,
  phase                 public.session_phase,
  created_at            timestamptz,
  round1_votes_per_user int,
  round2_votes_per_user int
)
language sql
security definer
stable
set search_path = public
as $$
  select s.id, s.name, s.phase, s.created_at, s.round1_votes_per_user, s.round2_votes_per_user
    from public.sessions s
   where s.archived_at is null
   limit 1;
$$;

revoke all on function public.get_public_session() from public;
grant execute on function public.get_public_session() to anon, authenticated;
