-- Migration 0014: Optional configurable negative votes (downvotes) in Round 2
--
-- Adds:
--   * sessions.round2_negative_votes_per_user (0..50, default 0 = disabled)
--
-- Updates:
--   * round2_votes.weight CHECK constraint widened to allow negative values:
--     weight <> 0 and weight between -50 and 100.
--   * enforce_round2_cap() enforces positive and negative vote budgets
--     independently, and rejects negative weights when disabled (0).
--   * submit_round2_ballot(uuid, jsonb) RPC replaces a voter's Round 2 ballot
--     atomically (SECURITY INVOKER so RLS and triggers still apply).
--   * get_results() also returns positive_points and negative_points so the
--     results page can show a clear +up / -down breakdown when enabled.
--   * get_public_session() includes round2_negative_votes_per_user.

-- 1. Add column + constraint to public.sessions
alter table public.sessions
  add column if not exists round2_negative_votes_per_user int not null default 0;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'sessions_round2_negative_votes_per_user_range'
      and conrelid = 'public.sessions'::regclass
  ) then
    alter table public.sessions
      add constraint sessions_round2_negative_votes_per_user_range
        check (round2_negative_votes_per_user between 0 and 50);
  end if;
end$$;

-- 2. Allow non-zero negative weights on public.round2_votes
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
      check (weight <> 0 and weight between -50 and 100);
end$$;

-- 3. Enforce independent positive & negative Round 2 budgets
create or replace function public.enforce_round2_cap()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  active_phase public.session_phase;
  max_pos      int;
  max_neg      int;
  total_pos    int;
  total_neg    int;
begin
  if NEW.weight = 0 then
    raise exception 'Round 2 vote weight cannot be 0.'
      using errcode = 'check_violation';
  end if;

  select phase, round2_votes_per_user, round2_negative_votes_per_user
    into active_phase, max_pos, max_neg
    from public.sessions
   where id = NEW.session_id;

  if active_phase is null then
    raise exception 'Unknown session %', NEW.session_id;
  end if;
  if active_phase <> 'round2' then
    raise exception 'Round 2 voting is not open (phase=%).', active_phase
      using errcode = 'check_violation';
  end if;

  if NEW.weight > 0 then
    select coalesce(sum(weight), 0) into total_pos
      from public.round2_votes
     where user_id = NEW.user_id
       and session_id = NEW.session_id
       and topic_id <> NEW.topic_id
       and weight > 0;

    if total_pos + NEW.weight > max_pos then
      raise exception 'Round 2 upvote total would exceed % (have %, adding %).',
        max_pos, total_pos, NEW.weight
        using errcode = 'check_violation';
    end if;
  else
    if max_neg <= 0 then
      raise exception 'Negative votes are not enabled for this session.'
        using errcode = 'check_violation';
    end if;

    select coalesce(sum(-weight), 0) into total_neg
      from public.round2_votes
     where user_id = NEW.user_id
       and session_id = NEW.session_id
       and topic_id <> NEW.topic_id
       and weight < 0;

    if total_neg + (-NEW.weight) > max_neg then
      raise exception 'Round 2 downvote total would exceed % (have %, adding %).',
        max_neg, total_neg, -NEW.weight
        using errcode = 'check_violation';
    end if;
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

-- 4. Atomic Round 2 ballot submission (SECURITY INVOKER respects RLS + triggers)
create or replace function public.submit_round2_ballot(
  p_session_id  uuid,
  p_allocations jsonb
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user_id   uuid := (select auth.uid());
  v_phase     public.session_phase;
  v_max_pos   int;
  v_max_neg   int;
  v_dup_count int;
  v_pos_sum   int;
  v_neg_sum   int;
begin
  if v_user_id is null then
    raise exception 'Please sign in.' using errcode = '28000';
  end if;

  select s.phase, s.round2_votes_per_user, s.round2_negative_votes_per_user
    into v_phase, v_max_pos, v_max_neg
    from public.sessions s
   where s.id = p_session_id;

  if v_phase is null then
    raise exception 'Session not found.' using errcode = 'P0002';
  end if;
  if v_phase <> 'round2' then
    raise exception 'Round 2 voting is not open (phase=%).', v_phase
      using errcode = 'check_violation';
  end if;

  if jsonb_typeof(p_allocations) <> 'array' then
    raise exception 'Invalid ballot payload.' using errcode = '22023';
  end if;

  -- Reject duplicate topic IDs
  select count(*) - count(distinct elem->>'topic_id')
    into v_dup_count
    from jsonb_array_elements(p_allocations) elem;
  if v_dup_count > 0 then
    raise exception 'Duplicate topic in Round 2 ballot.'
      using errcode = 'check_violation';
  end if;

  select
    coalesce(sum((elem->>'weight')::int) filter (where (elem->>'weight')::int > 0), 0),
    coalesce(sum(-((elem->>'weight')::int)) filter (where (elem->>'weight')::int < 0), 0)
    into v_pos_sum, v_neg_sum
    from jsonb_array_elements(p_allocations) elem;

  if v_pos_sum <> v_max_pos then
    raise exception 'Round 2 ballot must assign exactly % %.',
      v_max_pos,
      case when v_max_neg > 0
        then (case when v_max_pos = 1 then 'upvote' else 'upvotes' end)
        else (case when v_max_pos = 1 then 'vote' else 'votes' end)
      end
      using errcode = 'check_violation';
  end if;

  if v_neg_sum <> v_max_neg then
    if v_max_neg = 0 then
      raise exception 'Negative votes are not enabled for this session.'
        using errcode = 'check_violation';
    end if;
    raise exception 'Round 2 ballot must assign exactly % %.',
      v_max_neg,
      case when v_max_neg = 1 then 'downvote' else 'downvotes' end
      using errcode = 'check_violation';
  end if;

  delete from public.round2_votes
   where user_id = v_user_id and session_id = p_session_id;

  insert into public.round2_votes (user_id, topic_id, session_id, weight)
  select
    v_user_id,
    (elem->>'topic_id')::uuid,
    p_session_id,
    (elem->>'weight')::smallint
  from jsonb_array_elements(p_allocations) elem
  where (elem->>'weight')::int <> 0;
end;
$$;

revoke all on function public.submit_round2_ballot(uuid, jsonb) from public;
grant execute on function public.submit_round2_ballot(uuid, jsonb) to authenticated;

-- 5. Extend get_results() with positive_points & negative_points
drop function if exists public.get_results(uuid);

create or replace function public.get_results(p_session_id uuid)
returns table (
  rank            int,
  topic_id        uuid,
  topic_text      text,
  submitter       text,
  total_points    int,
  voter_count     int,
  positive_points int,
  negative_points int
)
language plpgsql
security definer
set search_path = public
as $$
declare
  podium int;
  runners int := 10;
begin
  select s.results_podium_count
    into podium
    from public.sessions s
   where s.id = p_session_id
     and s.phase = 'results';

  if podium is null then
    return;
  end if;

  return query
  with tallies as (
    select
      t.id as tid,
      t.topic_text as ttext,
      t.submitter as subm,
      coalesce(sum(r.weight), 0)::int as pts,
      count(distinct r.user_id)::int as voters,
      coalesce(sum(r.weight) filter (where r.weight > 0), 0)::int as pos_pts,
      coalesce(sum(-r.weight) filter (where r.weight < 0), 0)::int as neg_pts
    from public.topics t
    left join public.round2_votes r on r.topic_id = t.id
    where t.session_id = p_session_id
      and t.removed = false
    group by t.id, t.topic_text, t.submitter
    having coalesce(sum(r.weight), 0) > 0
  ),
  ranked as (
    select
      rank() over (order by pts desc)::int as rnk,
      tid,
      ttext,
      subm,
      pts,
      voters,
      pos_pts,
      neg_pts
    from tallies
  )
  select * from (
    select
      ranked.rnk,
      ranked.tid,
      ranked.ttext,
      ranked.subm,
      ranked.pts,
      ranked.voters,
      ranked.pos_pts,
      ranked.neg_pts
    from ranked
    where ranked.rnk <= podium
    order by ranked.rnk, ranked.voters desc, ranked.ttext
  ) podium_block
  union all
  select * from (
    select
      ranked.rnk,
      ranked.tid,
      ranked.ttext,
      ranked.subm,
      ranked.pts,
      ranked.voters,
      ranked.pos_pts,
      ranked.neg_pts
    from ranked
    where ranked.rnk > podium
    order by ranked.rnk, ranked.voters desc, ranked.ttext
    limit runners
  ) runners_block;
end;
$$;

revoke all on function public.get_results(uuid) from public;
grant execute on function public.get_results(uuid) to authenticated;

-- 6. Extend get_public_session() to include round2_negative_votes_per_user
drop function if exists public.get_public_session();

create or replace function public.get_public_session()
returns table (
  id                             uuid,
  name                           text,
  phase                          public.session_phase,
  created_at                     timestamptz,
  round1_votes_per_user          int,
  round2_votes_per_user          int,
  round2_negative_votes_per_user int
)
language sql
security definer
stable
set search_path = public
as $$
  select
    s.id,
    s.name,
    s.phase,
    s.created_at,
    s.round1_votes_per_user,
    s.round2_votes_per_user,
    s.round2_negative_votes_per_user
  from public.sessions s
  where s.archived_at is null
  limit 1;
$$;

revoke all on function public.get_public_session() from public;
grant execute on function public.get_public_session() to anon, authenticated;
