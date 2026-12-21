-- Migration 0012: DB-level enforcement for per-user submission caps
--
-- `sessions.submission_cap` was added in 0011_submissions.sql, but was only
-- checked in app code. This migration adds:
--   1. A CHECK constraint ensuring submission_cap is NULL (unlimited) or 1..1000.
--   2. A SECURITY DEFINER BEFORE INSERT trigger on public.submissions that
--      serializes concurrent inserts per (session_id, user_id) with a
--      transaction-scoped advisory lock and enforces both the phase gate and
--      the configured per-user cap.

-- 1. Validate submission_cap range (NULL = unlimited)
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'sessions_submission_cap_range'
      and conrelid = 'public.sessions'::regclass
  ) then
    alter table public.sessions
      add constraint sessions_submission_cap_range
        check (submission_cap is null or submission_cap between 1 and 1000);
  end if;
end$$;

-- 2. Enforce phase and submission_cap atomically on insert
create or replace function public.enforce_submission_cap()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phase          public.session_phase;
  v_submission_cap int;
  v_existing_count int;
begin
  -- Serialize concurrent inserts for the same user in the same session so two
  -- racing requests cannot both observe count < cap and slip past the limit.
  perform pg_advisory_xact_lock(
    hashtextextended(NEW.session_id::text || ':' || NEW.user_id::text, 0)
  );

  select s.phase, s.submission_cap
    into v_phase, v_submission_cap
    from public.sessions s
   where s.id = NEW.session_id;

  if v_phase is null then
    raise exception 'Unknown session %', NEW.session_id;
  end if;

  if v_phase <> 'submitting' then
    raise exception 'Topic submissions are closed (phase=%).', v_phase
      using errcode = 'check_violation';
  end if;

  if v_submission_cap is not null then
    select count(*) into v_existing_count
      from public.submissions
     where session_id = NEW.session_id
       and user_id = NEW.user_id;

    if v_existing_count >= v_submission_cap then
      raise exception 'You have reached the submission limit of % %.',
        v_submission_cap,
        case when v_submission_cap = 1 then 'topic' else 'topics' end
        using errcode = 'check_violation';
    end if;
  end if;

  return NEW;
end;
$$;

drop trigger if exists submission_cap_check on public.submissions;
create trigger submission_cap_check
before insert on public.submissions
for each row execute function public.enforce_submission_cap();
