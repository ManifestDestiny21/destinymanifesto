-- Applicant view for employers + employer-initiated messaging. Safe to re-run.
--
-- Privacy model:
--   * When a job seeker applies, the API copies ONLY the fields they chose to
--     share into the application row (shared_*). Employers never read
--     user_profiles directly.
--   * Employers can read applications to their own jobs (never "saved"
--     bookmarks) and can change only the status.
--   * Conversations and messages are readable by their two participants (and
--     admins). All writes go through server routes using the service role,
--     which enforce: employer-only start, approved employer, application to
--     the employer's own job, seeker block, rate limits and scam flagging.

-- ---------------------------------------------------------------------------
-- 1. What the seeker shared with this application
-- ---------------------------------------------------------------------------
alter table public.job_applications add column if not exists shared_name text;
alter table public.job_applications add column if not exists shared_location text;
alter table public.job_applications add column if not exists shared_about text;
alter table public.job_applications add column if not exists shared_phone text;
alter table public.job_applications add column if not exists shared_resume_path text;

-- Employers see applications (not saved bookmarks) to their own jobs.
drop policy if exists "Employers view applications to own jobs" on public.job_applications;
create policy "Employers view applications to own jobs"
on public.job_applications for select to authenticated
using (
  status <> 'saved'
  and exists (
    select 1 from public.jobs j
    where j.id = job_applications.job_id and j.employer_id = auth.uid()
  )
);

drop policy if exists "Employers update applicant status" on public.job_applications;
create policy "Employers update applicant status"
on public.job_applications for update to authenticated
using (
  status <> 'saved'
  and public.current_app_role() = 'employer'
  and exists (
    select 1 from public.jobs j
    where j.id = job_applications.job_id and j.employer_id = auth.uid()
  )
)
with check (
  status in ('applied', 'interview', 'offer', 'closed')
  and exists (
    select 1 from public.jobs j
    where j.id = job_applications.job_id and j.employer_id = auth.uid()
  )
);

-- Who may change what, for requests made with a user's token:
--   * the seeker: only saved -> applied (and the note/shared fields when applying);
--     they can't fake an interview or offer, or undo an employer's decision.
--   * the employer: only the status, and only among applied/interview/offer/closed.
create or replace function public.protect_job_application()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  is_seeker boolean;
begin
  if coalesce(auth.jwt() ->> 'role', '') not in ('authenticated', 'anon') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.status not in ('saved', 'applied') then
      raise exception 'Invalid application status';
    end if;
    return new;
  end if;

  is_seeker := auth.uid() = old.user_id;
  new.id := old.id;
  new.user_id := old.user_id;
  new.job_id := old.job_id;
  new.created_at := old.created_at;

  if is_seeker then
    if old.status = 'saved' and new.status in ('saved', 'applied') then
      return new;
    end if;
    -- Already applied: the seeker can't change status or what was shared.
    new.status := old.status;
    new.note := old.note;
    new.applied_at := old.applied_at;
    new.shared_name := old.shared_name;
    new.shared_location := old.shared_location;
    new.shared_about := old.shared_about;
    new.shared_phone := old.shared_phone;
    new.shared_resume_path := old.shared_resume_path;
    return new;
  end if;

  -- Employer (RLS already limited this to their own jobs).
  if new.status not in ('applied', 'interview', 'offer', 'closed') then
    raise exception 'Invalid application status';
  end if;
  new.note := old.note;
  new.applied_at := old.applied_at;
  new.shared_name := old.shared_name;
  new.shared_location := old.shared_location;
  new.shared_about := old.shared_about;
  new.shared_phone := old.shared_phone;
  new.shared_resume_path := old.shared_resume_path;
  return new;
end;
$$;

drop trigger if exists protect_job_application on public.job_applications;
create trigger protect_job_application
before insert or update on public.job_applications
for each row execute function public.protect_job_application();

-- ---------------------------------------------------------------------------
-- 2. Conversations (one per application, started by the employer)
-- ---------------------------------------------------------------------------
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null unique references public.job_applications(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  employer_id uuid not null references auth.users(id) on delete cascade,
  seeker_id uuid not null references auth.users(id) on delete cascade,
  blocked_by_seeker boolean not null default false,
  employer_last_read_at timestamp with time zone,
  seeker_last_read_at timestamp with time zone,
  last_message_at timestamp with time zone,
  created_at timestamp with time zone not null default timezone('utc'::text, now())
);

create index if not exists conversations_employer_idx on public.conversations (employer_id, last_message_at desc);
create index if not exists conversations_seeker_idx on public.conversations (seeker_id, last_message_at desc);

alter table public.conversations enable row level security;

-- Read-only for participants; writes happen server-side with the service role.
drop policy if exists "Participants view conversations" on public.conversations;
create policy "Participants view conversations"
on public.conversations for select to authenticated
using (auth.uid() in (employer_id, seeker_id) or public.current_is_admin());

-- ---------------------------------------------------------------------------
-- 3. Messages
-- ---------------------------------------------------------------------------
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 4000),
  flagged boolean not null default false,
  flag_reasons text[] not null default '{}',
  flag_reviewed_at timestamp with time zone,
  created_at timestamp with time zone not null default timezone('utc'::text, now())
);

create index if not exists messages_conversation_idx on public.messages (conversation_id, created_at);
create index if not exists messages_flagged_idx on public.messages (created_at) where flagged and flag_reviewed_at is null;

alter table public.messages enable row level security;

drop policy if exists "Participants view messages" on public.messages;
create policy "Participants view messages"
on public.messages for select to authenticated
using (
  public.current_is_admin()
  or exists (
    select 1 from public.conversations c
    where c.id = messages.conversation_id and auth.uid() in (c.employer_id, c.seeker_id)
  )
);

create or replace function public.touch_conversation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.conversations set last_message_at = new.created_at where id = new.conversation_id;
  return new;
end;
$$;

drop trigger if exists touch_conversation on public.messages;
create trigger touch_conversation
after insert on public.messages
for each row execute function public.touch_conversation();

-- ---------------------------------------------------------------------------
-- 4. Message reports
-- ---------------------------------------------------------------------------
create table if not exists public.message_reports (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reason text not null check (reason in ('scam', 'asks_for_money', 'personal_info', 'harassment', 'other')),
  details text check (char_length(details) <= 2000),
  status text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  created_at timestamp with time zone not null default timezone('utc'::text, now()),
  reviewed_at timestamp with time zone,
  unique (message_id, reporter_id)
);

alter table public.message_reports enable row level security;

-- Participants can report messages they received (not their own).
drop policy if exists "Participants report received messages" on public.message_reports;
create policy "Participants report received messages"
on public.message_reports for insert to authenticated
with check (
  reporter_id = auth.uid()
  and status = 'open'
  and exists (
    select 1
    from public.messages m
    join public.conversations c on c.id = m.conversation_id
    where m.id = message_reports.message_id
      and m.sender_id <> auth.uid()
      and auth.uid() in (c.employer_id, c.seeker_id)
  )
);

drop policy if exists "Reporters view own message reports" on public.message_reports;
create policy "Reporters view own message reports"
on public.message_reports for select to authenticated
using (reporter_id = auth.uid() or public.current_is_admin());
