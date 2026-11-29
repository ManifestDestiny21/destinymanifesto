import Link from "next/link";
import { JobCard } from "@/components/job-card";
import { Card } from "@/components/ui/card";
import type { JobsSource } from "@/lib/jobs/fetch-jobs";
import type { ApplicationStatus, Job } from "@/lib/types";

const FILTERS = [
  "Felony-friendly",
  "Entry level",
  "Weekly pay",
  "No CDL",
  "Match score",
];

function pageHref(page: number, query: string): string {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (page > 1) params.set("page", String(page));
  const qs = params.toString();
  return qs ? `/jobs?${qs}` : "/jobs";
}

export function JobsBoard({
  jobs,
  dataSource,
  applicationStatuses = {},
  seekerLocationLabel,
  query = "",
  page = 1,
  hasMore = false,
  total = jobs.length,
}: {
  jobs: Job[];
  dataSource: JobsSource;
  applicationStatuses?: Record<string, ApplicationStatus>;
  seekerLocationLabel?: string;
  query?: string;
  page?: number;
  hasMore?: boolean;
  total?: number;
}) {
  return (
    <div>
      {seekerLocationLabel ? (
        <p className="mb-2 text-sm text-[#7a7974]">
          Showing options for <span className="font-medium text-[#28251d]">{seekerLocationLabel}</span>
        </p>
      ) : null}
      {dataSource === "supabase" ? (
        <p className="mb-4 rounded-xl border border-[#437a22]/25 bg-[#437a22]/8 px-3 py-2 text-xs text-[#437a22]">
          Showing live jobs from employers on Destiny Manifesto with AI-generated summaries.
        </p>
      ) : dataSource === "mock" ? (
        <p className="mb-4 rounded-xl border border-[#964219]/25 bg-[#964219]/8 px-3 py-2 text-xs text-[#964219]">
          Local demo jobs for your area. Update your city and state in onboarding or settings to
          match where you want work.
        </p>
      ) : (
        <p
          role="alert"
          className="mb-4 rounded-xl border border-[#964219]/25 bg-[#964219]/8 px-3 py-2 text-xs text-[#964219]"
        >
          We&apos;re having trouble loading job listings right now. Please try again in a few
          minutes — your saved jobs and applications are safe.
        </p>
      )}
      <Card className="mb-6">
        <form action="/jobs" method="get" role="search" className="mb-3 flex gap-2">
          <input
            name="q"
            defaultValue={query}
            maxLength={100}
            aria-label="Search jobs"
            placeholder="Search jobs, employers, cities, skills..."
            className="w-full rounded-xl border border-[#7a7974]/25 bg-[#f7f6f2] px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded-xl bg-[#01696f] px-4 py-2 text-sm font-semibold text-white"
          >
            Search
          </button>
        </form>
        <div className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              className="rounded-full border border-[#7a7974]/25 px-3 py-1 text-xs font-medium hover:border-[#01696f]"
            >
              {f}
            </button>
          ))}
        </div>
      </Card>
      {jobs.length === 0 ? (
        dataSource === "unavailable" ? null : (
          <Card>
            <p className="text-sm text-[#7a7974]">
              {query
                ? "No jobs match your search yet. Try different keywords."
                : "No live listings near you yet. Employers can post jobs in the employer portal — they will appear here with AI summaries automatically."}
            </p>
          </Card>
        )
      ) : (
        <div className="space-y-4">
          {jobs.map((job) => (
            <JobCard
              key={job.id}
              job={job}
              applicationStatus={applicationStatuses[job.id] ?? null}
              liveJob={dataSource === "supabase"}
            />
          ))}
        </div>
      )}
      {page > 1 || hasMore ? (
        <nav aria-label="Pagination" className="mt-6 flex items-center justify-between text-sm">
          {page > 1 ? (
            <Link href={pageHref(page - 1, query)} className="font-medium text-[#01696f]">
              ← Previous
            </Link>
          ) : (
            <span />
          )}
          <span className="text-xs text-[#7a7974]">
            Page {page} · {total} {total === 1 ? "job" : "jobs"}
          </span>
          {hasMore ? (
            <Link href={pageHref(page + 1, query)} className="font-medium text-[#01696f]">
              Next →
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </div>
  );
}
