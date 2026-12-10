import Link from "next/link";
import { notFound } from "next/navigation";
import { ConversationThread } from "@/components/conversation-thread";
import { PageHeader } from "@/components/page-header";
import { requireRole } from "@/lib/auth/guards";
import { loadThread } from "@/lib/messaging/load";
import { isUuid } from "@/lib/validation";

export const dynamic = "force-dynamic";

export default async function SeekerConversationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const { supabase, user } = await requireRole("job_seeker");
  const thread = await loadThread(supabase, user.id, id);
  if (!thread || thread.conversation.seeker_id !== user.id) notFound();

  return (
    <div>
      <Link href="/messages" className="text-sm font-medium text-[#01696f]">
        ← All messages
      </Link>
      <PageHeader title={thread.counterpart} subtitle={`About: ${thread.jobTitle}`} />
      <ConversationThread
        conversationId={thread.conversation.id}
        viewerId={user.id}
        viewerSide="seeker"
        counterpart={thread.counterpart}
        messages={thread.messages}
        blocked={thread.conversation.blocked_by_seeker}
      />
    </div>
  );
}
