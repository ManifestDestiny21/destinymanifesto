-- One-off repair for the live database, which was built from an early version of
-- the schema: job_applications and most of the user_profiles columns are missing.
-- Run this INSTEAD of 20260101000000_base_schema, then the other migrations in
-- order (see README.md). Adds what's missing and removes
-- duplicate profiles. Safe to re-run.

alter table public.jobs add column if not exists employment_type text;
alter table public.jobs add column if not exists schedule text;
alter table public.jobs add column if not exists job_category text;
alter table public.jobs add column if not exists required_skills jsonb default '[]'::jsonb;
alter table public.jobs add column if not exists preferred_skills jsonb default '[]'::jsonb;
alter table public.jobs add column if not exists ai_summary text;
alter table public.jobs add column if not exists ai_tags jsonb default '[]'::jsonb;
alter table public.jobs add column if not exists felony_friendly_rating smallint
  check (felony_friendly_rating >= 0 and felony_friendly_rating <= 5);
alter table public.jobs add column if not exists ai_enriched_at timestamp with time zone;

alter table public.user_profiles add column if not exists first_name text;
alter table public.user_profiles add column if not exists last_name text;
alter table public.user_profiles add column if not exists about text;
alter table public.user_profiles add column if not exists email text;
alter table public.user_profiles add column if not exists date_of_birth date;
alter table public.user_profiles add column if not exists phone text;
alter table public.user_profiles add column if not exists phone_visible_to_employers boolean not null default false;
alter table public.user_profiles add column if not exists contact_consent boolean not null default false;
alter table public.user_profiles add column if not exists street_address text;
alter table public.user_profiles add column if not exists city text;
alter table public.user_profiles add column if not exists county text;
alter table public.user_profiles add column if not exists state text;
alter table public.user_profiles add column if not exists zip_code text;
alter table public.user_profiles add column if not exists resume_url text;
alter table public.user_profiles add column if not exists heard_about_us text;
alter table public.user_profiles add column if not exists preferred_name text;
alter table public.user_profiles add column if not exists search_radius_miles integer;
alter table public.user_profiles add column if not exists profile_data jsonb;

create table if not exists public.job_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  status text not null default 'saved' check (status in ('saved', 'applied', 'interview', 'offer', 'closed')),
  note text,
  applied_at timestamp with time zone,
  created_at timestamp with time zone not null default timezone('utc'::text, now()),
  updated_at timestamp with time zone not null default timezone('utc'::text, now()),
  unique (user_id, job_id)
);

-- The live table allowed several profiles per user. Keep each person's finished
-- profile, or their most recently updated one. Back up first.
delete from public.user_profiles p
using (
  select id, row_number() over (
    partition by user_id
    order by coalesce(onboarding_completed, false) desc, updated_at desc nulls last, created_at desc nulls last
  ) as position
  from public.user_profiles
  where user_id is not null
) ranked
where p.id = ranked.id and ranked.position > 1;

update public.user_profiles
set onboarding_completed = coalesce(onboarding_completed, false),
    created_at = coalesce(created_at, now()),
    updated_at = coalesce(updated_at, now())
where onboarding_completed is null or created_at is null or updated_at is null;

alter table public.user_profiles
  alter column id set default gen_random_uuid(),
  alter column user_id set not null,
  alter column onboarding_completed set default false,
  alter column onboarding_completed set not null,
  alter column created_at set default timezone('utc'::text, now()),
  alter column created_at set not null,
  alter column updated_at set default timezone('utc'::text, now()),
  alter column updated_at set not null;

-- Saving a profile relies on there being one row per user.
do $$
declare
  t text;
begin
  foreach t in array array['company_profiles', 'user_profiles'] loop
    if not exists (
      select 1
      from pg_index i
      join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
      where i.indrelid = format('public.%I', t)::regclass
        and i.indisunique and i.indnkeyatts = 1 and i.indpred is null and a.attname = 'user_id'
    ) then
      execute format('create unique index %I on public.%I (user_id)', t || '_user_id_unique', t);
    end if;
  end loop;
end $$;

alter table public.company_profiles enable row level security;
alter table public.jobs enable row level security;
alter table public.user_profiles enable row level security;
alter table public.job_applications enable row level security;

-- The access rules (policies) all come from the later migrations.
