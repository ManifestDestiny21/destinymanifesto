# Database

The schema lives in [`migrations/`](migrations/) as numbered files that run in order:

| Migration | What it does |
|---|---|
| `20260101000000_base_schema` | Tables (`jobs`, `company_profiles`, `user_profiles`, `job_applications`) and baseline RLS |
| `20260101000100_fix_onboarding` | Onboarding columns and the `bootstrap_user_profile()` function |
| `20260101000200_relax_profile_columns` | Lets profile rows be created before name/email are filled in |
| `20261122000000_security_hardening` | Server-controlled roles, role-aware RLS, locked AI columns, private resumes bucket |
| `20261126000000_rate_limits` | Per-user API rate limits |
| `20261126000100_trust_safety` | Employer approval, hidden listings, job reports, admin flag |
| `20261209000000_applicants_messaging` | What applicants share with employers, applicant status, employer-initiated messaging, message reports |
| `20261226000000_launch_blockers` | Keeps evidence of reported content, re-reviews employers who change name or website, enforces write limits in the database |

Never edit a migration that has already been applied. Add a new file instead
(`supabase migration new <name>`).

## Applying migrations with the Supabase CLI (recommended)

One-time setup:

```bash
brew install supabase/tap/supabase
supabase init            # adds supabase/config.toml; keeps the migrations folder
supabase login
supabase link --project-ref <your-project-ref>
```

### The existing production database

It was built by hand from an early version of the schema: in December 2026 it had
no `job_applications` table and most `user_profiles` columns were missing. Don't
run `base_schema` on it. Back it up, then run `repair-partial-base.sql` followed
by every later migration, pasted into the SQL Editor as one query. If any part
fails, nothing is changed. On a Mac, this copies all of it:

```bash
cat supabase/repair-partial-base.sql $(ls supabase/migrations/*.sql | tail -n +2) | pbcopy
```

Then run `check.sql`: every row should say `true`. If you use the CLI later, tell
it these migrations are already applied before the first `supabase db push`:

```bash
supabase migration repair --status applied $(ls supabase/migrations | cut -d_ -f1)
```

### A new / local database

```bash
supabase start      # local Postgres in Docker
supabase db reset   # runs every migration from scratch
```

## Without the CLI

Paste each file into the Supabase SQL Editor **in the order above**.

## After `trust_safety`: make yourself an admin

```sql
update auth.users
set raw_app_meta_data = raw_app_meta_data || '{"is_admin": true}'::jsonb
where email = 'you@example.com';
```

Sign out and back in, then open `/admin`.
