import type { SupabaseClient } from "@supabase/supabase-js";
import type { ApplicationStatus, Job } from "@/lib/types";
import { fetchVisibleJobsByIds } from "@/lib/jobs/fetch-jobs";
import { isPersistableJobId } from "@/lib/jobs/ids";

export { isPersistableJobId };

const MAX_SAVED_APPLICATIONS = 200;

export type JobApplicationRow = {
  id: string;
  user_id: string;
  job_id: string;
  status: ApplicationStatus;
  note: string | null;
  applied_at: string | null;
  created_at: string;
  updated_at: string;
};

export async function fetchApplicationStatusMap(
  supabase: SupabaseClient,
  userId: string,
  jobIds: string[]
): Promise<Record<string, ApplicationStatus>> {
  const persistableIds = jobIds.filter(isPersistableJobId);
  if (!persistableIds.length) return {};

  const { data } = await supabase
    .from("job_applications")
    .select("job_id, status")
    .eq("user_id", userId)
    .in("job_id", persistableIds);

  const map: Record<string, ApplicationStatus> = {};
  for (const row of data ?? []) {
    map[row.job_id] = row.status as ApplicationStatus;
  }
  return map;
}

export type SavedJobEntry = {
  application: JobApplicationRow;
  /** null when the listing was hidden, removed, or couldn't be loaded. */
  job: Job | null;
};

export type SavedJobsResult = {
  entries: SavedJobEntry[];
  /** The saved-jobs list itself could not be read. */
  loadFailed: boolean;
  /** Some listing details could not be read; those entries have `job: null`. */
  detailsUnavailable: boolean;
};

export async function fetchSavedJobsForUser(
  supabase: SupabaseClient,
  userId: string
): Promise<SavedJobsResult> {
  const { data: applications, error } = await supabase
    .from("job_applications")
    .select("*")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(MAX_SAVED_APPLICATIONS);

  if (error) {
    console.error("[job-applications] could not load saved jobs:", error.message);
    return { entries: [], loadFailed: true, detailsUnavailable: false };
  }

  if (!applications?.length) {
    return { entries: [], loadFailed: false, detailsUnavailable: false };
  }

  const rows = applications as JobApplicationRow[];
  const { jobs, ok } = await fetchVisibleJobsByIds(rows.map((row) => row.job_id));

  return {
    // Keep entries whose listing was hidden or removed so users can still see their history.
    entries: rows.map((application) => ({ application, job: jobs.get(application.job_id) ?? null })),
    loadFailed: false,
    detailsUnavailable: !ok,
  };
}

export function formatAppliedDate(iso: string | null | undefined): string | undefined {
  if (!iso) return undefined;
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}
