import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  getConversationForParticipant,
  type ConversationRow,
  type MessageRow,
} from "@/lib/messaging/server";
import { createAdminClient } from "@/lib/supabase/admin";

export type ConversationSummary = {
  id: string;
  jobTitle: string;
  counterpart: string;
  lastMessageAt: string | null;
  unread: boolean;
  blocked: boolean;
};

export type Thread = {
  conversation: ConversationRow;
  messages: MessageRow[];
  jobTitle: string;
  counterpart: string;
};

type Side = "employer" | "seeker";

const MAX_CONVERSATIONS = 100;
const MAX_MESSAGES = 500;

/** Reads go through the caller's own client, so RLS limits them to their conversations. */
export async function listConversations(
  supabase: SupabaseClient,
  userId: string,
  side: Side
): Promise<{ conversations: ConversationSummary[]; loadFailed: boolean }> {
  const { data, error } = await supabase
    .from("conversations")
    .select("*")
    .eq(side === "employer" ? "employer_id" : "seeker_id", userId)
    .order("last_message_at", { ascending: false, nullsFirst: false })
    .limit(MAX_CONVERSATIONS);

  if (error) {
    console.error("[messaging] list conversations:", error.message);
    return { conversations: [], loadFailed: true };
  }

  const rows = (data ?? []) as ConversationRow[];
  const [titles, counterparts] = await Promise.all([
    jobTitles(supabase, rows.map((r) => r.job_id)),
    counterpartNames(supabase, rows, side),
  ]);

  return {
    loadFailed: false,
    conversations: rows.map((row) => {
      const lastRead = side === "employer" ? row.employer_last_read_at : row.seeker_last_read_at;
      return {
        id: row.id,
        jobTitle: titles.get(row.job_id) ?? "A job",
        counterpart: counterparts.get(row.id) ?? (side === "employer" ? "Applicant" : "Employer"),
        lastMessageAt: row.last_message_at,
        unread: Boolean(row.last_message_at && (!lastRead || row.last_message_at > lastRead)),
        blocked: row.blocked_by_seeker,
      };
    }),
  };
}

export async function loadThread(
  supabase: SupabaseClient,
  userId: string,
  conversationId: string
): Promise<Thread | null> {
  const conversation = await getConversationForParticipant(supabase, conversationId, userId);
  if (!conversation) return null;

  const side: Side = conversation.employer_id === userId ? "employer" : "seeker";
  const [{ data: messages }, titles, counterparts] = await Promise.all([
    supabase
      .from("messages")
      .select("id, conversation_id, sender_id, body, flagged, flag_reasons, created_at")
      .eq("conversation_id", conversation.id)
      // Newest first, so a very long conversation drops its oldest messages, not its latest.
      .order("created_at", { ascending: false })
      .limit(MAX_MESSAGES),
    jobTitles(supabase, [conversation.job_id]),
    counterpartNames(supabase, [conversation], side),
  ]);

  // Mark as read. Only the caller's own read column is touched.
  const admin = createAdminClient();
  if (admin) {
    await admin
      .from("conversations")
      .update({ [side === "employer" ? "employer_last_read_at" : "seeker_last_read_at"]: new Date().toISOString() })
      .eq("id", conversation.id);
  }

  return {
    conversation,
    messages: ((messages ?? []) as MessageRow[]).reverse(),
    jobTitle: titles.get(conversation.job_id) ?? "A job",
    counterpart: counterparts.get(conversation.id) ?? (side === "employer" ? "Applicant" : "Employer"),
  };
}

async function jobTitles(supabase: SupabaseClient, ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const { data } = await supabase.from("jobs").select("id, title").in("id", [...new Set(ids)]);
  return new Map((data ?? []).map((j) => [j.id as string, j.title as string]));
}

/** Seekers see the company name; employers see the name the applicant shared. */
async function counterpartNames(
  supabase: SupabaseClient,
  rows: ConversationRow[],
  side: Side
): Promise<Map<string, string>> {
  if (!rows.length) return new Map();

  if (side === "seeker") {
    const { data } = await supabase
      .from("company_profiles")
      .select("user_id, company_name")
      .in("user_id", [...new Set(rows.map((r) => r.employer_id))]);
    const byEmployer = new Map((data ?? []).map((c) => [c.user_id as string, c.company_name as string]));
    return new Map(rows.map((r) => [r.id, byEmployer.get(r.employer_id) ?? "Employer"]));
  }

  const { data } = await supabase
    .from("job_applications")
    .select("id, shared_name")
    .in("id", rows.map((r) => r.application_id));
  const byApplication = new Map((data ?? []).map((a) => [a.id as string, (a.shared_name as string) || "Applicant"]));
  return new Map(rows.map((r) => [r.id, byApplication.get(r.application_id) ?? "Applicant"]));
}
