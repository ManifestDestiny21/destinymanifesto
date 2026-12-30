-- Read-only. Shows which parts of the schema a database has, and any access
-- rule that didn't come from this repository.
select * from (values
  ('1 base_schema',           to_regclass('public.job_applications') is not null
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'user_profiles' and column_name = 'first_name')),
  ('2 fix_onboarding',        exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'user_profiles' and column_name = 'onboarding_step')),
  ('3 relax_profile_columns', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'user_profiles' and column_name = 'first_name' and is_nullable = 'YES')),
  ('4 security_hardening',    to_regproc('public.current_app_role') is not null),
  ('5 rate_limits',           to_regclass('public.rate_limits') is not null),
  ('6 trust_safety',          to_regclass('public.job_reports') is not null),
  ('7 applicants_messaging',  to_regclass('public.message_reports') is not null),
  ('8 launch_blockers',       to_regclass('public.moderation_evidence') is not null
     and (select count(*) from pg_trigger where tgname like 'write_limit_%') = 10)
) as t(item, ok)
union all
select 'Unexpected rule on ' || case when schemaname = 'public' then '' else schemaname || '.' end || tablename || ': ' || policyname, false
from pg_policies
where schemaname in ('public', 'storage') and policyname not in (
  'Employers delete own company profile',
  'Employers delete own jobs',
  'Employers insert own company profile',
  'Employers insert own jobs',
  'Employers update applicant status',
  'Employers update own company profile',
  'Employers update own jobs',
  'Employers view applications to own jobs',
  'Job seekers create own applications',
  'Job seekers delete own bookmarks',
  'Job seekers file reports',
  'Job seekers update own applications',
  'Job seekers view own applications',
  'Participants report received messages',
  'Participants view conversations',
  'Participants view messages',
  'Reporters see own reports',
  'Reporters view own message reports',
  'Users can insert own profile',
  'Users can select own profile',
  'Users can update own profile',
  'Users delete own resume',
  'Users read own resume',
  'Users update own resume',
  'Users upload own resume',
  'View approved company profiles',
  'View visible jobs'
)
order by 1;
