import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { getCompanyProfile } from "@/lib/employer/company-profile";

export type ConversationRow = {
  id: string;
  application_id: string;
  job_id: string;
  employer_id: string;
  seeker_id: string;
  blocked_by_seeker: boolean;
  employer_last_read_at: string | null;
  seeker_last_read_at: string | null;
  last_message_at: string | null;
  created_at: string;
};

export type MessageRow = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  flagged: boolean;
  flag_reasons: string[];
  created_at: string;
};

/** Pending or rejected employers can't contact job seekers. */
export async function isApprovedEmployer(supabase: SupabaseClient, userId: string): Promise<boolean> {
  const company = await getCompanyProfile(supabase, userId);
  return company?.approval_status === "approved";
}

/**
 * A listing hidden by an admin (or auto-hidden after reports) closes messaging
 * for it, so a suspected scammer can't keep contacting the people who applied.
 * Employers can read their own jobs, including hidden ones.
 */
export async function isJobHidden(supabase: SupabaseClient, jobId: string): Promise<boolean> {
  const { data } = await supabase.from("jobs").select("hidden").eq("id", jobId).maybeSingle();
  return !data || data.hidden === true;
}

/**
 * Load a conversation the caller takes part in. Uses the caller's own client,
 * so RLS returns nothing for conversations they aren't in.
 */
export async function getConversationForParticipant(
  supabase: SupabaseClient,
  conversationId: string,
  userId: string
): Promise<ConversationRow | null> {
  const { data } = await supabase
    .from("conversations")
    .select("*")
    .eq("id", conversationId)
    .maybeSingle();

  const conversation = (data as ConversationRow | null) ?? null;
  if (!conversation) return null;
  if (conversation.employer_id !== userId && conversation.seeker_id !== userId) return null;
  return conversation;
}
