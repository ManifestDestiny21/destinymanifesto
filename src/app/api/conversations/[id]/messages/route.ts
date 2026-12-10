import type { User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { serverError } from "@/lib/api-errors";
import { getUserRole } from "@/lib/auth/roles";
import { detectScamSignals } from "@/lib/messaging/scam-signals";
import { getConversationForParticipant, isApprovedEmployer, isJobHidden } from "@/lib/messaging/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isUuid, messageSchema, parseJsonBody } from "@/lib/validation";

/** Send a message in a conversation the caller is part of. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const limited = await enforceRateLimit(supabase, "messages:send");
  if (limited) return limited;

  const parsed = await parseJsonBody(request, messageSchema);
  if ("error" in parsed) return parsed.error;

  const conversation = await getConversationForParticipant(supabase, id, user.id);
  if (!conversation) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const denied = await checkCanSend(supabase, user, conversation);
  if (denied) return denied;

  const admin = createAdminClient();
  if (!admin) {
    return serverError("send message", "service role missing", "Messaging is temporarily unavailable.", 503);
  }

  const signals = detectScamSignals(parsed.data.body);
  const now = new Date().toISOString();

  const { data: message, error } = await admin
    .from("messages")
    .insert({
      conversation_id: conversation.id,
      sender_id: user.id,
      body: parsed.data.body,
      flagged: signals.length > 0,
      flag_reasons: signals,
    })
    .select("id, created_at, flagged")
    .single();

  if (error) {
    return serverError("send message", error, "Could not send your message.");
  }

  // Your own message counts as read up to now.
  const readColumn = user.id === conversation.employer_id ? "employer_last_read_at" : "seeker_last_read_at";
  await admin.from("conversations").update({ [readColumn]: now }).eq("id", conversation.id);

  return NextResponse.json({ message }, { status: 201 });
}

async function checkCanSend(
  supabase: Awaited<ReturnType<typeof createClient>>,
  user: User,
  conversation: { employer_id: string; seeker_id: string; job_id: string; blocked_by_seeker: boolean }
): Promise<NextResponse | null> {
  if (conversation.blocked_by_seeker) {
    const who = user.id === conversation.seeker_id ? "You've blocked this employer. Unblock to reply." : "This conversation is closed.";
    return NextResponse.json({ error: who }, { status: 403 });
  }

  const role = getUserRole(user);
  if (user.id === conversation.employer_id) {
    if (role !== "employer" || !(await isApprovedEmployer(supabase, user.id))) {
      return NextResponse.json({ error: "Your company isn't approved to message applicants." }, { status: 403 });
    }
    if (await isJobHidden(supabase, conversation.job_id)) {
      return NextResponse.json(
        { error: "This listing is hidden, so messaging for it is closed." },
        { status: 403 }
      );
    }
    return null;
  }

  if (user.id === conversation.seeker_id && role === "job_seeker") {
    return null;
  }

  return NextResponse.json({ error: "Not found" }, { status: 404 });
}
