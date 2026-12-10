import { NextResponse } from "next/server";
import { serverError } from "@/lib/api-errors";
import { requireApiRole } from "@/lib/auth/api";
import { isApprovedEmployer, isJobHidden } from "@/lib/messaging/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseJsonBody, startConversationSchema } from "@/lib/validation";

/**
 * An approved employer opens (or reopens) a conversation with someone who
 * applied to one of their jobs. Job seekers can't start conversations, and
 * nobody can message people who haven't applied.
 */
export async function POST(request: Request) {
  const auth = await requireApiRole("employer");
  if ("error" in auth) return auth.error;
  const { supabase, user } = auth;

  const limited = await enforceRateLimit(supabase, "conversations:create");
  if (limited) return limited;

  const parsed = await parseJsonBody(request, startConversationSchema);
  if ("error" in parsed) return parsed.error;

  if (!(await isApprovedEmployer(supabase, user.id))) {
    return NextResponse.json(
      { error: "Your company must be approved before you can message applicants." },
      { status: 403 }
    );
  }

  // RLS: visible only if it's a real application (not a bookmark) to this employer's job.
  const { data: application, error: appError } = await supabase
    .from("job_applications")
    .select("id, user_id, job_id, status")
    .eq("id", parsed.data.application_id)
    .maybeSingle();

  if (appError) {
    return serverError("start conversation: load application", appError);
  }
  if (!application || application.status === "saved") {
    return NextResponse.json({ error: "Application not found" }, { status: 404 });
  }

  if (await isJobHidden(supabase, application.job_id)) {
    return NextResponse.json(
      { error: "This listing is hidden, so messaging for it is closed." },
      { status: 403 }
    );
  }

  const admin = createAdminClient();
  if (!admin) {
    return serverError("start conversation", "service role missing", "Messaging is temporarily unavailable.", 503);
  }

  const { data: existing } = await admin
    .from("conversations")
    .select("id")
    .eq("application_id", application.id)
    .maybeSingle();
  if (existing) {
    return NextResponse.json({ id: existing.id });
  }

  const { data: created, error: createError } = await admin
    .from("conversations")
    .insert({
      application_id: application.id,
      job_id: application.job_id,
      employer_id: user.id,
      seeker_id: application.user_id,
    })
    .select("id")
    .single();

  if (createError) {
    // Two clicks at once: the unique constraint means it already exists.
    if (createError.code === "23505") {
      const { data: raced } = await admin
        .from("conversations")
        .select("id")
        .eq("application_id", application.id)
        .maybeSingle();
      if (raced) return NextResponse.json({ id: raced.id });
    }
    return serverError("start conversation", createError, "Could not start the conversation.");
  }

  return NextResponse.json({ id: created.id }, { status: 201 });
}
