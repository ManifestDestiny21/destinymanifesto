-- Launch blockers. Safe to re-run. See supabase/README.md for how to apply.
--
--   1. Keeps a copy of reported content, so deleting a job, application or
--      account can't erase the evidence against it.
--   2. Sends approved employers back to review when they change their company
--      name or website.
--   3. Enforces write limits in the database, so calling the Supabase API
--      directly can't get around the app's rate limits.

-- ---------------------------------------------------------------------------
-- 1. Moderation evidence
-- ---------------------------------------------------------------------------
-- One row per report or auto-flagged message, copied when it happens (so later
-- edits don't change it either). Deliberately has no foreign keys: nothing a
-- user deletes can cascade into this table. The reporter's identity is not
-- stored, so a reporter's own account deletion stays complete.
create table if not exists public.moderation_evidence (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('job_report', 'message_report', 'flagged_message')),
  source_id uuid not null,            -- job_reports.id, message_reports.id or messages.id
  subject_user_id uuid,               -- who posted the job / sent the message
  company_name text,
  title text,                         -- job title
  content text,                       -- job description or message body
  reasons text[] not null default '{}',
  details text,
  created_at timestamp with time zone not null default now(),
  source_removed_at timestamp with time zone,  -- set when the original is deleted
  reviewed_at timestamp with time zone,
  unique (kind, source_id)
);

create index if not exists moderation_evidence_removed_idx
on public.moderation_evidence (source_removed_at)
where source_removed_at is not null and reviewed_at is null;

-- No policies: only the service role (admin page) and the triggers below use it.
alter table public.moderation_evidence enable row level security;
revoke all on public.moderation_evidence from anon, authenticated;
grant select, update on public.moderation_evidence to service_role;

create or replace function public.capture_job_report()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.moderation_evidence
    (kind, source_id, subject_user_id, company_name, title, content, reasons, details)
  select 'job_report', new.id, j.employer_id, c.company_name, j.title, j.description,
         array[new.reason], new.details
  from public.jobs j
  left join public.company_profiles c on c.user_id = j.employer_id
  where j.id = new.job_id
  on conflict (kind, source_id) do nothing;
  return new;
end;
$$;

create or replace function public.capture_message_report()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.moderation_evidence
    (kind, source_id, subject_user_id, company_name, title, content, reasons, details)
  select 'message_report', new.id, m.sender_id, c.company_name, j.title, m.body,
         array[new.reason], new.details
  from public.messages m
  join public.conversations v on v.id = m.conversation_id
  left join public.jobs j on j.id = v.job_id
  left join public.company_profiles c on c.user_id = m.sender_id
  where m.id = new.message_id
  on conflict (kind, source_id) do nothing;
  return new;
end;
$$;

create or replace function public.capture_flagged_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.moderation_evidence
    (kind, source_id, subject_user_id, company_name, title, content, reasons)
  select 'flagged_message', new.id, new.sender_id, c.company_name, j.title, new.body, new.flag_reasons
  from public.conversations v
  left join public.jobs j on j.id = v.job_id
  left join public.company_profiles c on c.user_id = new.sender_id
  where v.id = new.conversation_id
  on conflict (kind, source_id) do nothing;
  return new;
end;
$$;

-- When the original goes away (directly or through a cascade), surface the copy
-- to admins, unless an admin had already dealt with it.
create or replace function public.mark_evidence_source_removed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.moderation_evidence
  set source_removed_at = now(),
      reviewed_at = coalesce(
        reviewed_at,
        case
          when tg_table_name = 'messages' then (to_jsonb(old) ->> 'flag_reviewed_at')::timestamptz
          when to_jsonb(old) ->> 'status' <> 'open'
            then coalesce((to_jsonb(old) ->> 'reviewed_at')::timestamptz, now())
        end
      )
  where kind = tg_argv[0] and source_id = old.id;
  return old;
end;
$$;

drop trigger if exists capture_job_report on public.job_reports;
create trigger capture_job_report
after insert on public.job_reports
for each row execute function public.capture_job_report();

drop trigger if exists capture_message_report on public.message_reports;
create trigger capture_message_report
after insert on public.message_reports
for each row execute function public.capture_message_report();

drop trigger if exists capture_flagged_message on public.messages;
create trigger capture_flagged_message
after insert on public.messages
for each row when (new.flagged) execute function public.capture_flagged_message();

drop trigger if exists job_report_removed on public.job_reports;
create trigger job_report_removed
after delete on public.job_reports
for each row execute function public.mark_evidence_source_removed('job_report');

drop trigger if exists message_report_removed on public.message_reports;
create trigger message_report_removed
after delete on public.message_reports
for each row execute function public.mark_evidence_source_removed('message_report');

drop trigger if exists flagged_message_removed on public.messages;
create trigger flagged_message_removed
after delete on public.messages
for each row when (old.flagged) execute function public.mark_evidence_source_removed('flagged_message');

-- Copy reports and flags that already exist.
insert into public.moderation_evidence
  (kind, source_id, subject_user_id, company_name, title, content, reasons, details, created_at)
select 'job_report', r.id, j.employer_id, c.company_name, j.title, j.description,
       array[r.reason], r.details, r.created_at
from public.job_reports r
join public.jobs j on j.id = r.job_id
left join public.company_profiles c on c.user_id = j.employer_id
on conflict (kind, source_id) do nothing;

insert into public.moderation_evidence
  (kind, source_id, subject_user_id, company_name, title, content, reasons, details, created_at)
select 'message_report', r.id, m.sender_id, c.company_name, j.title, m.body,
       array[r.reason], r.details, r.created_at
from public.message_reports r
join public.messages m on m.id = r.message_id
join public.conversations v on v.id = m.conversation_id
left join public.jobs j on j.id = v.job_id
left join public.company_profiles c on c.user_id = m.sender_id
on conflict (kind, source_id) do nothing;

insert into public.moderation_evidence
  (kind, source_id, subject_user_id, company_name, title, content, reasons, created_at)
select 'flagged_message', m.id, m.sender_id, c.company_name, j.title, m.body, m.flag_reasons, m.created_at
from public.messages m
join public.conversations v on v.id = m.conversation_id
left join public.jobs j on j.id = v.job_id
left join public.company_profiles c on c.user_id = m.sender_id
where m.flagged
on conflict (kind, source_id) do nothing;

-- Job seekers can remove bookmarks, but not applications they've sent (deleting
-- one would also delete the conversation). Account deletion still removes them.
drop policy if exists "Job seekers manage own applications" on public.job_applications;
drop policy if exists "Job seekers view own applications" on public.job_applications;
drop policy if exists "Job seekers create own applications" on public.job_applications;
drop policy if exists "Job seekers update own applications" on public.job_applications;
drop policy if exists "Job seekers delete own bookmarks" on public.job_applications;

create policy "Job seekers view own applications"
on public.job_applications for select to authenticated
using (auth.uid() = user_id);

create policy "Job seekers create own applications"
on public.job_applications for insert to authenticated
with check (auth.uid() = user_id and public.current_app_role() = 'job_seeker');

create policy "Job seekers update own applications"
on public.job_applications for update to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id and public.current_app_role() = 'job_seeker');

create policy "Job seekers delete own bookmarks"
on public.job_applications for delete to authenticated
using (auth.uid() = user_id and status = 'saved');

-- ---------------------------------------------------------------------------
-- 2. Re-review when an approved employer changes identity
-- ---------------------------------------------------------------------------
alter table public.company_profiles add column if not exists review_note text;

-- "https://www.Acme.com/" and "acme.com" are the same website.
create or replace function public.normalize_website(p_website text)
returns text
language sql
immutable
set search_path = ''
as $$
  select rtrim(regexp_replace(lower(trim(coalesce(p_website, ''))), '^(https?://)?(www\.)?', ''), '/');
$$;

create or replace function public.protect_company_approval()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  changes text[] := '{}';
begin
  if coalesce(auth.jwt() ->> 'role', '') not in ('authenticated', 'anon') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.approval_status := 'pending';
    new.reviewed_at := null;
    new.review_note := null;
    return new;
  end if;

  new.approval_status := old.approval_status;
  new.reviewed_at := old.reviewed_at;
  new.review_note := old.review_note;
  new.user_id := old.user_id;

  if old.approval_status = 'approved' then
    if lower(trim(new.company_name)) is distinct from lower(trim(old.company_name)) then
      changes := changes || format('Name was "%s".', old.company_name);
    end if;
    if public.normalize_website(new.website) is distinct from public.normalize_website(old.website) then
      changes := changes || format('Website was "%s".', coalesce(old.website, 'not given'));
    end if;

    if cardinality(changes) > 0 then
      new.approval_status := 'pending';
      new.review_note := 'Changed after approval. ' || array_to_string(changes, ' ');
    end if;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Write limits enforced in the database
-- ---------------------------------------------------------------------------

-- Internal counter. Not callable by users.
create or replace function public.bump_rate_limit(p_key text, p_limit integer, p_window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  bucket timestamp with time zone :=
    to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  current_count integer;
begin
  insert into public.rate_limits as r (key, window_start, count)
  values (p_key, bucket, 1)
  on conflict (key, window_start) do update set count = r.count + 1
  returning r.count into current_count;

  if random() < 0.01 then
    delete from public.rate_limits where window_start < now() - interval '1 day';
  end if;

  return current_count <= p_limit;
end;
$$;

revoke all on function public.bump_rate_limit(text, integer, integer) from public, anon, authenticated;

-- Same signature as before, but only accepts the app's own actions, so nobody
-- can fill the table with made-up keys. Add new actions from
-- src/lib/rate-limit.ts here in a new migration (a test checks they match).
create or replace function public.check_rate_limit(
  p_action text,
  p_limit integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return false;
  end if;

  if p_window_seconds is distinct from 3600 or p_action is null or p_action not in (
    'jobs:create', 'jobs:update', 'jobs:delete',
    'company-profile:save',
    'user-profile:create', 'user-profile:update',
    'job-applications:write', 'job-reports:create',
    'account:delete',
    'applications:status',
    'conversations:create', 'conversations:block',
    'messages:send', 'messages:report'
  ) then
    raise exception 'Unknown rate limit action';
  end if;

  return public.bump_rate_limit(p_action || ':' || auth.uid()::text, p_limit, p_window_seconds);
end;
$$;

-- Trigger arguments: action name, writes allowed per hour. Counts each row
-- written with a user's token; the service role is not limited.
create or replace function public.enforce_write_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') not in ('authenticated', 'anon')
     or current_setting('app.moderation', true) = 'on' then
    return new;
  end if;

  if not public.bump_rate_limit(
    'db:' || tg_argv[0] || ':' || coalesce(auth.uid()::text, 'anon'), tg_argv[1]::integer, 3600
  ) then
    -- PostgREST turns PT429 into an HTTP 429 response.
    raise sqlstate 'PT429' using message = 'Too many requests. Please wait a bit and try again.';
  end if;
  return new;
end;
$$;

do $$
declare
  t record;
begin
  for t in
    select * from (values
      ('jobs',             'insert', 'jobs-insert',             20),
      ('jobs',             'update', 'jobs-update',             60),
      ('company_profiles', 'insert', 'company-profiles-insert', 30),
      ('company_profiles', 'update', 'company-profiles-update', 30),
      ('user_profiles',    'insert', 'user-profiles-insert',    30),
      ('user_profiles',    'update', 'user-profiles-update',   260),
      ('job_applications', 'insert', 'job-applications-insert', 120),
      ('job_applications', 'update', 'job-applications-update', 300),
      ('job_reports',      'insert', 'job-reports-insert',      20),
      ('message_reports',  'insert', 'message-reports-insert',  20)
    ) as v(tbl, op, action, max_per_hour)
  loop
    execute format('drop trigger if exists %I on public.%I', 'write_limit_' || t.op, t.tbl);
    execute format(
      'create trigger %I before %s on public.%I for each row execute function public.enforce_write_limit(%L, %L)',
      'write_limit_' || t.op, t.op, t.tbl, t.action, t.max_per_hour
    );
  end loop;
end $$;
