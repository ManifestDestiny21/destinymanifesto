import { jobsForSeeker } from "@/lib/local-content";
import type { DbJobRow } from "@/lib/jobs/db-types";
import { isPersistableJobId } from "@/lib/jobs/ids";
import { mapDbJobToDisplay } from "@/lib/jobs/map-to-display";
import { createAdminClient } from "@/lib/supabase/admin";

// Reads go through the `seeker_visible_jobs` view (supabase/migrations/*_trust_safety.sql), which
// excludes hidden listings and employers that haven't been approved. The service
// role bypasses RLS, so this view is what keeps those listings out of the feed.
import type { Job } from "@/lib/types";
import {
  locationMatchesMarket,
  type SeekerLocation,
} from "@/lib/user-profile";

type JobRow = Omit<DbJobRow, "company_profiles">;

/**
 * - `supabase`: real listings (the list may be empty).
 * - `mock`: demo content, only ever produced when demo mode is on.
 * - `unavailable`: the live feed could not be read; show an outage message.
 */
export type JobsSource = "supabase" | "mock" | "unavailable";

export type JobFeed = {
  jobs: Job[];
  source: JobsSource;
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
};

export type FeedOptions = {
  page?: number;
  pageSize?: number;
  query?: string;
};

export const JOBS_PAGE_SIZE = 20;
/** Upper bound on rows read per request, so one page view can't scan the whole table. */
const MAX_FEED_ROWS = 500;
const ID_CHUNK_SIZE = 100;

const JOB_COLUMNS = `
  id,
  employer_id,
  title,
  location,
  salary_range,
  description,
  felon_friendly,
  employment_type,
  schedule,
  job_category,
  required_skills,
  preferred_skills,
  ai_summary,
  ai_tags,
  felony_friendly_rating,
  ai_enriched_at,
  created_at
`;

/** Demo jobs are for local development and explicit demo deployments, never silent production fallbacks. */
export function isDemoModeEnabled(): boolean {
  return process.env.NODE_ENV !== "production" || process.env.ENABLE_DEMO_MODE === "true";
}

function demoJobsForLocation(seekerLocation?: SeekerLocation | null): Job[] {
  if (!seekerLocation) {
    return jobsForSeeker({
      city: "Nashville",
      state: "TN",
      zip: "37203",
      label: "Nashville, TN",
    });
  }
  return jobsForSeeker(seekerLocation);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function matchesQuery(job: Job, query: string): boolean {
  return (
    job.title.toLowerCase().includes(query) ||
    job.employer.toLowerCase().includes(query) ||
    job.location.toLowerCase().includes(query) ||
    job.description.toLowerCase().includes(query)
  );
}

export function buildFeed(all: Job[], source: JobsSource, options: FeedOptions): JobFeed {
  const query = options.query?.trim().toLowerCase();
  const filtered = query ? all.filter((job) => matchesQuery(job, query)) : all;
  const pageSize = clamp(Math.floor(options.pageSize ?? JOBS_PAGE_SIZE), 1, 100);
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const page = clamp(Math.floor(options.page ?? 1), 1, totalPages);
  const start = (page - 1) * pageSize;

  return {
    jobs: filtered.slice(start, start + pageSize),
    source,
    page,
    pageSize,
    total: filtered.length,
    hasMore: page < totalPages,
  };
}

/** The live feed could not be read (misconfiguration or a database error). */
function failedFeed(
  reason: string,
  seekerLocation: SeekerLocation | null | undefined,
  options: FeedOptions
): JobFeed {
  console.error(`[jobs] live feed unavailable: ${reason}`);
  if (isDemoModeEnabled()) {
    return buildFeed(demoJobsForLocation(seekerLocation), "mock", options);
  }
  return buildFeed([], "unavailable", options);
}

/** The feed was read fine but there is nothing to show for this seeker. */
function emptyFeed(
  seekerLocation: SeekerLocation | null | undefined,
  options: FeedOptions
): JobFeed {
  if (isDemoModeEnabled()) {
    return buildFeed(demoJobsForLocation(seekerLocation), "mock", options);
  }
  return buildFeed([], "supabase", options);
}

async function companiesByUser(
  admin: NonNullable<ReturnType<typeof createAdminClient>>,
  employerIds: string[]
) {
  const { data, error } = await admin
    .from("company_profiles")
    .select("user_id, company_name, felon_friendly")
    .in("user_id", employerIds);

  if (error) {
    // Listings still render; only the employer name/flag is missing.
    console.error("[jobs] could not load company profiles:", error.message);
  }

  return new Map(
    (data ?? []).map((c) => [
      c.user_id as string,
      { company_name: c.company_name as string, felon_friendly: c.felon_friendly as boolean },
    ])
  );
}

export async function fetchLiveJobs(
  seekerLocation?: SeekerLocation | null,
  options: FeedOptions = {}
): Promise<JobFeed> {
  try {
    const admin = createAdminClient();
    if (!admin) {
      return failedFeed("Supabase service credentials are not configured", seekerLocation, options);
    }

    const { data: jobRows, error } = await admin
      .from("seeker_visible_jobs")
      .select(JOB_COLUMNS)
      .order("created_at", { ascending: false })
      .limit(MAX_FEED_ROWS);

    if (error) {
      return failedFeed(error.message, seekerLocation, options);
    }

    if (!jobRows?.length) {
      return emptyFeed(seekerLocation, options);
    }

    const employerIds = [...new Set(jobRows.map((j) => j.employer_id as string))];
    const companyByUser = await companiesByUser(admin, employerIds);

    const mapped = (jobRows as unknown as JobRow[]).map((row) =>
      mapDbJobToDisplay(
        { ...row, company_profiles: companyByUser.get(row.employer_id) ?? null },
        companyByUser.get(row.employer_id) ?? null
      )
    );

    if (seekerLocation) {
      const local = mapped.filter((job) => locationMatchesMarket(job.location, seekerLocation));
      if (local.length === 0) {
        // Live jobs exist elsewhere, but none near this seeker.
        return emptyFeed(seekerLocation, options);
      }
      return buildFeed(local, "supabase", options);
    }

    return buildFeed(mapped, "supabase", options);
  } catch (err) {
    return failedFeed(
      err instanceof Error ? err.message : "unexpected error",
      seekerLocation,
      options
    );
  }
}

/** Visible live listings for the given ids. `ok` is false if any lookup failed. */
export async function fetchVisibleJobsByIds(
  ids: string[]
): Promise<{ jobs: Map<string, Job>; ok: boolean }> {
  const jobs = new Map<string, Job>();
  const uniqueIds = [...new Set(ids.filter(isPersistableJobId))];
  if (!uniqueIds.length) return { jobs, ok: true };

  try {
    const admin = createAdminClient();
    if (!admin) {
      console.error("[jobs] Supabase service credentials are not configured");
      return { jobs, ok: false };
    }

    let ok = true;
    for (let i = 0; i < uniqueIds.length; i += ID_CHUNK_SIZE) {
      const chunk = uniqueIds.slice(i, i + ID_CHUNK_SIZE);
      const { data: rows, error } = await admin
        .from("seeker_visible_jobs")
        .select(JOB_COLUMNS)
        .in("id", chunk);

      if (error) {
        console.error("[jobs] lookup by id failed:", error.message);
        ok = false;
        continue;
      }
      if (!rows?.length) continue;

      const employerIds = [...new Set(rows.map((r) => r.employer_id as string))];
      const companyByUser = await companiesByUser(admin, employerIds);

      for (const row of rows as unknown as JobRow[]) {
        const company = companyByUser.get(row.employer_id) ?? null;
        jobs.set(row.id, mapDbJobToDisplay({ ...row, company_profiles: company }, company));
      }
    }

    return { jobs, ok };
  } catch (err) {
    console.error("[jobs] lookup by id failed:", err instanceof Error ? err.message : err);
    return { jobs, ok: false };
  }
}

export async function fetchLiveJobById(
  id: string,
  seekerLocation?: SeekerLocation | null
): Promise<{
  job: Job | null;
  source: JobsSource;
}> {
  let lookupFailed = false;

  if (isPersistableJobId(id)) {
    const { jobs, ok } = await fetchVisibleJobsByIds([id]);
    const job = jobs.get(id);
    if (job) return { job, source: "supabase" };
    if (!ok) lookupFailed = true;
  }

  if (isDemoModeEnabled()) {
    const demo = demoJobsForLocation(seekerLocation).find((j) => j.id === id);
    if (demo) return { job: demo, source: "mock" };

    const { JOBS } = await import("@/lib/mock-data");
    const mock = JOBS.find((j) => j.id === id) ?? null;
    if (mock) return { job: mock, source: "mock" };
  }

  return { job: null, source: lookupFailed ? "unavailable" : "supabase" };
}
