import { NextResponse } from "next/server";
import { buildSharedFields } from "@/lib/applications/share";
import { requireApiRole } from "@/lib/auth/api";
import { normalizeOnboardingProfile } from "@/lib/user-profile";
import { getJobSeekerProfile } from "@/lib/user-profile-server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { serverError } from "@/lib/api-errors";
import { jobApplicationSchema, parseJsonBody } from "@/lib/validation";
import { fetchSavedJobsForUser, isPersistableJobId } from "@/lib/job-applications";
import type { ApplicationStatus } from "@/lib/types";

function getAuthenticatedUser() {
  return requireApiRole("job_seeker");
}

export async function GET(request: Request) {
  const auth = await getAuthenticatedUser();
  if ("error" in auth) return auth.error;

  const { supabase, user } = auth;
  const { searchParams } = new URL(request.url);
  const jobIdsParam = searchParams.get("job_ids");

  if (jobIdsParam) {
    const jobIds = jobIdsParam.split(",").filter(Boolean).slice(0, 200);
    const persistableIds = jobIds.filter(isPersistableJobId);

    if (!persistableIds.length) {
      return NextResponse.json({ statuses: {} });
    }

    const { data, error } = await supabase
      .from("job_applications")
      .select("job_id, status")
      .eq("user_id", user.id)
      .in("job_id", persistableIds);

    if (error) {
      return serverError("job applications", error);
    }

    const statuses: Record<string, ApplicationStatus> = {};
    for (const row of data ?? []) {
      statuses[row.job_id] = row.status as ApplicationStatus;
    }

    return NextResponse.json({ statuses });
  }

  const { entries, loadFailed } = await fetchSavedJobsForUser(supabase, user.id);
  if (loadFailed) {
    return NextResponse.json(
      { error: "Could not load your saved jobs right now. Please try again." },
      { status: 503 }
    );
  }
  return NextResponse.json({
    applications: entries.map(({ application, job }) => ({
      ...application,
      job,
    })),
  });
}

export async function POST(request: Request) {
  const auth = await getAuthenticatedUser();
  if ("error" in auth) return auth.error;

  const { supabase, user } = auth;
  const limited = await enforceRateLimit(supabase, "job-applications:write");
  if (limited) return limited;
  const parsed = await parseJsonBody(request, jobApplicationSchema);
  if ("error" in parsed) {
    return NextResponse.json(
      { error: "This job cannot be saved or applied to yet. Try a live employer listing." },
      { status: 400 }
    );
  }
  const { job_id: jobId, action, note, share } = parsed.data;

  const { data: job, error: jobError } = await supabase
    .from("jobs")
    .select("id")
    .eq("id", jobId)
    .maybeSingle();

  if (jobError || !job) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }

  const now = new Date().toISOString();

  const { data: existing } = await supabase
    .from("job_applications")
    .select("*")
    .eq("user_id", user.id)
    .eq("job_id", jobId)
    .maybeSingle();

  if (action === "save") {
    if (existing) {
      return NextResponse.json({
        application: existing,
        status: existing.status as ApplicationStatus,
      });
    }

    const { data, error } = await supabase
      .from("job_applications")
      .insert({
        user_id: user.id,
        job_id: jobId,
        status: "saved",
        updated_at: now,
      })
      .select("*")
      .single();

    if (error) {
      return serverError("job applications", error);
    }

    return NextResponse.json({ application: data, status: "saved" as ApplicationStatus });
  }

  // Already applied (or further along): don't overwrite what the employer has
  // done (interview/offer/closed) or what was originally shared.
  if (existing && existing.status !== "saved") {
    return NextResponse.json({
      application: existing,
      status: existing.status as ApplicationStatus,
    });
  }

  // Snapshot only what the seeker chose to share; employers never read the profile.
  const profileRow = await getJobSeekerProfile(supabase, user.id).catch(() => null);
  const shared = buildSharedFields(
    profileRow ? normalizeOnboardingProfile(profileRow) : null,
    share
  );

  const payload = {
    user_id: user.id,
    job_id: jobId,
    status: "applied" as const,
    note,
    applied_at: now,
    updated_at: now,
    ...shared,
  };

  const { data, error } = existing
    ? await supabase
        .from("job_applications")
        .update(payload)
        .eq("id", existing.id)
        .select("*")
        .single()
    : await supabase.from("job_applications").insert(payload).select("*").single();

  if (error) {
    return serverError("job applications", error);
  }

  return NextResponse.json({ application: data, status: "applied" as ApplicationStatus });
}

export async function DELETE(request: Request) {
  const auth = await getAuthenticatedUser();
  if ("error" in auth) return auth.error;

  const { supabase, user } = auth;
  const limited = await enforceRateLimit(supabase, "job-applications:write");
  if (limited) return limited;
  const { searchParams } = new URL(request.url);
  const jobId = searchParams.get("job_id");

  if (!jobId || !isPersistableJobId(jobId)) {
    return NextResponse.json({ error: "Invalid job id" }, { status: 400 });
  }

  const { data: existing } = await supabase
    .from("job_applications")
    .select("status")
    .eq("user_id", user.id)
    .eq("job_id", jobId)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ success: true });
  }

  if (existing.status !== "saved") {
    return NextResponse.json(
      { error: "Only saved jobs can be removed. Applied jobs stay in your tracker." },
      { status: 400 }
    );
  }

  const { error } = await supabase
    .from("job_applications")
    .delete()
    .eq("user_id", user.id)
    .eq("job_id", jobId);

  if (error) {
    return serverError("job applications", error);
  }

  return NextResponse.json({ success: true });
}
