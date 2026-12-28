import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { RATE_LIMITS } from "@/lib/rate-limit";

/**
 * Runs the real migrations in an in-memory Postgres and checks the rules by
 * acting as different users, the way someone calling the Supabase API directly would.
 */

const MIGRATIONS = path.resolve(__dirname, "../supabase/migrations");
const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort();
const read = (file: string) => readFileSync(path.join(MIGRATIONS, file), "utf8");

// The parts of Supabase the migrations rely on.
const SUPABASE_STUB = `
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create schema storage;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb, raw_app_meta_data jsonb);
create function auth.jwt() returns jsonb language sql stable as
  $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as
  $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
grant usage on schema auth, storage, public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`;

let db: PGlite;
let counter = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++counter).padStart(12, "0")}`;

type Row = Record<string, unknown>;
const sql = async (query: string, params: unknown[] = []) => (await db.query<Row>(query, params)).rows;

/** Run a query with a user's token, like a direct Supabase API call. */
async function as(userId: string, query: string, params: unknown[] = []) {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: userId, role: "authenticated" }),
    ]);
    await tx.exec("set local role authenticated");
    const result = await tx.query<Row>(query, params);
    return { rows: result.rows, affected: result.affectedRows ?? 0 };
  });
}

async function newUser(role: "employer" | "job_seeker") {
  const id = uuid();
  await sql("insert into auth.users values ($1, $2, $3, '{}')", [id, `${id}@example.test`, { role }]);
  return id;
}

async function approvedEmployer(name = "Good Co", website: string | null = "https://good.test/") {
  const id = await newUser("employer");
  await as(id, "insert into company_profiles (user_id, company_name, website) values ($1, $2, $3)", [id, name, website]);
  await sql("update company_profiles set approval_status = 'approved' where user_id = $1", [id]);
  return id;
}

async function newJob(employerId: string) {
  const id = uuid();
  await as(
    employerId,
    "insert into jobs (id, employer_id, title, location, description) values ($1, $2, 'Packer', 'Austin, TX', 'Original text')",
    [id, employerId]
  );
  return id;
}

async function applicationWithMessage(employerId: string, seekerId: string, jobId: string, flagged = false) {
  const [application, conversation, message] = [uuid(), uuid(), uuid()];
  await as(seekerId, "insert into job_applications (id, user_id, job_id, status) values ($1, $2, $3, 'applied')", [
    application, seekerId, jobId,
  ]);
  await sql(
    "insert into conversations (id, application_id, job_id, employer_id, seeker_id) values ($1, $2, $3, $4, $5)",
    [conversation, application, jobId, employerId, seekerId]
  );
  await sql(
    "insert into messages (id, conversation_id, sender_id, body, flagged, flag_reasons) values ($1, $2, $3, 'Send gift cards', $4, '{gift_cards}')",
    [message, conversation, employerId, flagged]
  );
  return { application, message };
}

const evidenceFor = (userId: string) =>
  sql("select * from moderation_evidence where subject_user_id = $1 order by kind", [userId]);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STUB);
  for (const file of files) await db.exec(read(file));
}, 60_000);

describe("migrations", () => {
  it("can run the latest migration twice", async () => {
    await db.exec(read(files[files.length - 1]));
  });

  it("enables row level security on every table", async () => {
    expect(
      await sql(
        "select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity"
      )
    ).toEqual([]);
  });
});

describe("moderation evidence", () => {
  it("survives the employer editing and deleting a reported job", async () => {
    const employer = await approvedEmployer("Shady Co");
    const seeker = await newUser("job_seeker");
    const job = await newJob(employer);
    await as(seeker, "insert into job_reports (job_id, reporter_id, reason, details) values ($1, $2, 'scam', 'Asked for $50')", [job, seeker]);

    await as(employer, "update jobs set description = 'Nothing to see' where id = $1", [job]);
    expect((await as(employer, "delete from jobs where id = $1", [job])).affected).toBe(1);

    const [evidence] = await evidenceFor(employer);
    expect(evidence).toMatchObject({
      kind: "job_report", company_name: "Shady Co", title: "Packer", content: "Original text", details: "Asked for $50",
    });
    expect(evidence.source_removed_at).not.toBeNull();
    expect(evidence.reviewed_at).toBeNull();
  });

  it("survives the employer deleting their account", async () => {
    const employer = await approvedEmployer("Gone Co");
    const seeker = await newUser("job_seeker");
    const { message } = await applicationWithMessage(employer, seeker, await newJob(employer), true);
    await as(seeker, "insert into message_reports (message_id, reporter_id, reason) values ($1, $2, 'scam')", [message, seeker]);

    await sql("delete from auth.users where id = $1", [employer]);

    const evidence = await evidenceFor(employer);
    expect(evidence.map((e) => e.kind)).toEqual(["flagged_message", "message_report"]);
    for (const item of evidence) {
      expect(item).toMatchObject({ company_name: "Gone Co", content: "Send gift cards", reviewed_at: null });
      expect(item.source_removed_at).not.toBeNull();
    }
  });

  it("doesn't resurface reports an admin already handled", async () => {
    const employer = await approvedEmployer();
    const seeker = await newUser("job_seeker");
    const job = await newJob(employer);
    await as(seeker, "insert into job_reports (job_id, reporter_id, reason) values ($1, $2, 'other')", [job, seeker]);
    await sql("update job_reports set status = 'dismissed', reviewed_at = now() where job_id = $1", [job]);
    await as(employer, "delete from jobs where id = $1", [job]);
    expect((await evidenceFor(employer))[0].reviewed_at).not.toBeNull();
  });

  it("can't be read or changed by users", async () => {
    const seeker = await newUser("job_seeker");
    await expect(as(seeker, "select * from moderation_evidence")).rejects.toThrow(/permission denied/);
    await expect(as(seeker, "delete from moderation_evidence")).rejects.toThrow(/permission denied/);
  });
});

describe("job applications", () => {
  it("lets seekers remove bookmarks but not applications they sent", async () => {
    const employer = await approvedEmployer();
    const seeker = await newUser("job_seeker");
    const { application, message } = await applicationWithMessage(employer, seeker, await newJob(employer));
    const bookmarked = await newJob(employer);
    await as(seeker, "insert into job_applications (user_id, job_id) values ($1, $2)", [seeker, bookmarked]);

    expect((await as(seeker, "delete from job_applications where id = $1", [application])).affected).toBe(0);
    expect(await sql("select id from messages where id = $1", [message])).toHaveLength(1);
    expect((await as(seeker, "delete from job_applications where job_id = $1", [bookmarked])).affected).toBe(1);
  });

  it("still lets a seeker apply to a job they saved", async () => {
    const seeker = await newUser("job_seeker");
    const job = await newJob(await approvedEmployer());
    await as(seeker, "insert into job_applications (user_id, job_id) values ($1, $2)", [seeker, job]);
    const { rows } = await as(seeker, "update job_applications set status = 'applied' where job_id = $1 returning status", [job]);
    expect(rows).toEqual([{ status: "applied" }]);
  });

  it("still lets the employer update an applicant's status", async () => {
    const employer = await approvedEmployer();
    const { application } = await applicationWithMessage(employer, await newUser("job_seeker"), await newJob(employer));
    const { rows } = await as(employer, "update job_applications set status = 'interview' where id = $1 returning status", [application]);
    expect(rows).toEqual([{ status: "interview" }]);
  });
});

describe("employer re-review", () => {
  const status = async (id: string) =>
    (await sql("select approval_status, review_note from company_profiles where user_id = $1", [id]))[0];

  it("sends a renamed company back to review and hides its jobs", async () => {
    const employer = await approvedEmployer("Good Co");
    const seeker = await newUser("job_seeker");
    const job = await newJob(employer);
    expect((await as(seeker, "select id from jobs where id = $1", [job])).rows).toHaveLength(1);

    await as(employer, "update company_profiles set company_name = 'Amazon Official' where user_id = $1", [employer]);

    expect(await status(employer)).toEqual({
      approval_status: "pending",
      review_note: 'Changed after approval. Name was "Good Co".',
    });
    expect((await as(seeker, "select id from jobs where id = $1", [job])).rows).toHaveLength(0);
  });

  it("reviews a new website, but not other edits or a reformatted address", async () => {
    const employer = await approvedEmployer("Good Co", "good.test");
    await as(
      employer,
      "update company_profiles set website = 'https://www.good.test/', description = 'New', company_name = 'good co ' where user_id = $1",
      [employer]
    );
    expect((await status(employer)).approval_status).toBe("approved");
    await as(employer, "update company_profiles set website = 'https://evil.test/' where user_id = $1", [employer]);
    expect((await status(employer)).approval_status).toBe("pending");
  });

  it("doesn't let an employer approve themselves or clear the note", async () => {
    const employer = await approvedEmployer();
    await as(employer, "update company_profiles set company_name = 'Other' where user_id = $1", [employer]);
    await as(employer, "update company_profiles set approval_status = 'approved', review_note = null where user_id = $1", [employer]);
    const after = await status(employer);
    expect(after.approval_status).toBe("pending");
    expect(after.review_note).not.toBeNull();
  });
});

describe("write limits", () => {
  const bulkInsert = (n: number) =>
    `insert into jobs (employer_id, title, location, description) select $1, 'Job', 'X', 'X' from generate_series(1, ${n})`;

  it("stops bulk job posting through the API, but allows the normal limit", async () => {
    const employer = await approvedEmployer();
    await expect(as(employer, bulkInsert(500), [employer])).rejects.toMatchObject({ code: "PT429" });
    expect((await as(employer, bulkInsert(20), [employer])).affected).toBe(20);
    await expect(as(employer, bulkInsert(1), [employer])).rejects.toMatchObject({ code: "PT429" });
  });

  it("doesn't limit the service role", async () => {
    const employer = await approvedEmployer();
    await sql(bulkInsert(50), [employer]);
  });

  it("accepts every action the app uses and rejects made-up ones", async () => {
    const user = await newUser("job_seeker");
    for (const [action, { limit, windowSeconds }] of Object.entries(RATE_LIMITS)) {
      const { rows } = await as(user, "select check_rate_limit($1, $2, $3) as ok", [action, limit, windowSeconds]);
      expect(rows, action).toEqual([{ ok: true }]);
    }
    await expect(as(user, "select check_rate_limit('junk', 1, 3600)")).rejects.toThrow(/Unknown/);
    await expect(as(user, "select check_rate_limit('jobs:create', 1, 61)")).rejects.toThrow(/Unknown/);
    await expect(as(user, "select bump_rate_limit('x', 1, 3600)")).rejects.toThrow(/permission denied/);
  });
});
