import { NextResponse } from "next/server";
import { serverError } from "@/lib/api-errors";
import { requireApiRole } from "@/lib/auth/api";
import { enforceRateLimit } from "@/lib/rate-limit";
import { applicationStatusSchema, isUuid, parseJsonBody } from "@/lib/validation";

/** Employer moves an applicant to interview / offer / closed (or back to applied). */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const auth = await requireApiRole("employer");
  if ("error" in auth) return auth.error;
  const { supabase } = auth;

  const limited = await enforceRateLimit(supabase, "applications:status");
  if (limited) return limited;

  const parsed = await parseJsonBody(request, applicationStatusSchema);
  if ("error" in parsed) return parsed.error;

  // RLS only matches applications (not saved bookmarks) to this employer's own jobs.
  const { data, error } = await supabase
    .from("job_applications")
    .update({ status: parsed.data.status, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select("id, status")
    .maybeSingle();

  if (error) {
    return serverError("update applicant status", error, "Could not update the applicant.");
  }
  if (!data) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return NextResponse.json({ status: data.status });
}
