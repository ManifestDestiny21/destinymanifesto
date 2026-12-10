import { NextResponse } from "next/server";
import { serverError } from "@/lib/api-errors";
import { enforceRateLimit } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { messageReportSchema, parseJsonBody } from "@/lib/validation";

/** Report a message you received. RLS ensures you're in the conversation and didn't send it. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const limited = await enforceRateLimit(supabase, "messages:report");
  if (limited) return limited;

  const parsed = await parseJsonBody(request, messageReportSchema);
  if ("error" in parsed) return parsed.error;

  const { error } = await supabase.from("message_reports").insert({
    message_id: parsed.data.message_id,
    reporter_id: user.id,
    reason: parsed.data.reason,
    details: parsed.data.details,
  });

  // 23505: already reported by this user.
  if (error && error.code !== "23505") {
    return serverError("report message", error, "Could not send your report. Please try again.");
  }

  return NextResponse.json({ success: true }, { status: 201 });
}
