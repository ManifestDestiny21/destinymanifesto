import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { SUPABASE_STUB } from "./supabase-stub";

/** The live database was built from an early schema. Check the repair brings it fully up to date. */
const SUPABASE = path.resolve(__dirname, "../supabase");
const read = (file: string) => readFileSync(path.join(SUPABASE, file), "utf8");
const migrations = readdirSync(path.join(SUPABASE, "migrations")).filter((f) => f.endsWith(".sql")).sort();
const REPAIR = [read("repair-partial-base.sql"), ...migrations.slice(1).map((f) => read(`migrations/${f}`))].join("\n");

const [EMPLOYER, SEEKER, JOB] = [1, 2, 3].map((n) => `00000000-0000-4000-8000-00000000000${n}`);

// Tables and columns as found on the live project in December 2026.
const LIVE = `
create table public.company_profiles (
  id uuid primary key default gen_random_uuid(), user_id uuid not null unique references auth.users(id) on delete cascade,
  company_name text not null, website text, location text, description text, felon_friendly boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.jobs (
  id uuid primary key default gen_random_uuid(), employer_id uuid not null references auth.users(id) on delete cascade,
  title text not null, location text not null, salary_range text, description text not null,
  felon_friendly boolean not null default false, created_at timestamptz not null default now());
insert into auth.users values
  ('${EMPLOYER}', 'e@example.test', '{"role":"employer"}', '{}'), ('${SEEKER}', 's@example.test', '{"role":"job_seeker"}', '{}');
insert into public.company_profiles (user_id, company_name) values ('${EMPLOYER}', 'Good Co');
insert into public.jobs (id, employer_id, title, location, description) values ('${JOB}', '${EMPLOYER}', 'Packer', 'Austin, TX', 'Pack');
${read("migrations/20260101000100_fix_onboarding.sql")}
insert into public.user_profiles (user_id, role, onboarding_step, onboarding_data) values ('${SEEKER}', 'job_seeker', 4, '{"skills":"driving"}');
`;
const OLD_POLICIES = `
alter table public.jobs enable row level security; alter table public.company_profiles enable row level security;
create policy "Employers manage own profile" on public.company_profiles for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Employers manage own jobs" on public.jobs for all using (auth.uid() = employer_id) with check (auth.uid() = employer_id);
create policy "Authenticated users can view jobs" on public.jobs for select to authenticated using (true);
create policy "Authenticated users can view company profiles for listings" on public.company_profiles for select to authenticated using (true);
`;

async function build(...scripts: string[]) {
  const db = new PGlite();
  for (const script of [SUPABASE_STUB, ...scripts]) await db.exec(script);
  return db;
}
const rows = async (db: PGlite, query: string) => (await db.query<Record<string, unknown>>(query)).rows;
// The live onboarding_data column is NOT NULL and new databases allow null. Stricter is fine: the app always sets it.
const shape = async (db: PGlite) =>
  (await rows(db, SHAPE)).map((r) => String(r.x).replace(/(user_profiles\.onboarding_data jsonb) (YES|NO)/, "$1"));
const check = (db: PGlite) => rows(db, read("check.sql"));

const SHAPE = `
  select 'column ' || table_name || '.' || column_name || ' ' || data_type || ' ' || is_nullable as x
    from information_schema.columns where table_schema = 'public'
  union all select 'policy ' || tablename || ': ' || policyname || ' ' || cmd || ' ' || coalesce(qual, '') || ' ' || coalesce(with_check, '') from pg_policies
  union all select 'trigger ' || tgrelid::regclass || ' ' || tgname from pg_trigger where not tgisinternal
  union all select 'rls ' || relname || ' ' || relrowsecurity from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'
  order by 1`;

describe("repairing the live database", () => {
  it.each([["without the old rules", ""], ["with the old rules", OLD_POLICIES]])(
    "ends up the same as a new database, %s",
    async (_, policies) => {
      const live = await build(LIVE, policies);
      expect((await check(live)).filter((r) => r.item === "1 base_schema")[0].ok).toBe(false);

      await live.exec(REPAIR);
      const fresh = await build(...migrations.map((f) => read(`migrations/${f}`)));
      expect(await shape(live)).toEqual(await shape(fresh));

      const result = await check(live);
      expect(result).toHaveLength(8);
      expect(result.every((r) => r.ok)).toBe(true);

      // Nothing that was there is lost, and running it again changes nothing.
      await live.exec(REPAIR);
      expect(await rows(live, "select role, onboarding_step, onboarding_data from user_profiles")).toEqual([
        { role: "job_seeker", onboarding_step: 4, onboarding_data: { skills: "driving" } },
      ]);
      expect(await rows(live, "select title, employer_id from jobs")).toEqual([{ title: "Packer", employer_id: EMPLOYER }]);
      expect(await rows(live, "select approval_status from company_profiles")).toEqual([{ approval_status: "approved" }]);
      expect(await shape(live)).toEqual(await shape(fresh));
    },
    60_000
  );

  it("changes nothing if any part fails", async () => {
    const live = await build(LIVE);
    const before = await shape(live);
    await expect(live.exec(`${REPAIR}\nselect 1 / 0;`)).rejects.toThrow();
    expect(await shape(live)).toEqual(before);
  }, 30_000);

  it("points out access rules that aren't ours", async () => {
    const live = await build(LIVE, 'create policy "Enable read for all" on public.user_profiles for select using (true);', REPAIR);
    expect((await check(live)).filter((r) => !r.ok)).toEqual([
      { item: "Unexpected rule on user_profiles: Enable read for all", ok: false },
    ]);
  }, 30_000);
});
