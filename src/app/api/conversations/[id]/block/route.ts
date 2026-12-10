import { NextResponse } from "next/server";
import { serverError } from "@/lib/api-errors";
import { requireApiRole } from "@/lib/auth/api";
import { getConversationForParticipant } from "@/lib/messaging/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { blockConversationSchema, isUuid, parseJsonBody } from "@/lib/validation";

/** A job seeker blocks (or unblocks) an employer in one conversation. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const auth = await requireApiRole("job_seeker");
  if ("error" in auth) return auth.error;
  const { supabase, user } = auth;

  const limited = await enforceRateLimit(supabase, "conversations:block");
  if (limited) return limited;

  const parsed = await parseJsonBody(request, blockConversationSchema);
  if ("error" in parsed) return parsed.error;

  const conversation = await getConversationForParticipant(supabase, id, user.id);
  if (!conversation || conversation.seeker_id !== user.id) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const admin = createAdminClient();
  if (!admin) {
    return serverError("block conversation", "service role missing", "Please try again later.", 503);
  }

  const { error } = await admin
    .from("conversations")
    .update({ blocked_by_seeker: parsed.data.blocked })
    .eq("id", conversation.id)
    .eq("seeker_id", user.id);

  if (error) {
    return serverError("block conversation", error, "Could not update the conversation.");
  }

  return NextResponse.json({ blocked: parsed.data.blocked });
}
