import { ConversationList } from "@/components/conversation-list";
import { PageHeader } from "@/components/page-header";
import { requireRole } from "@/lib/auth/guards";
import { listConversations } from "@/lib/messaging/load";

export const dynamic = "force-dynamic";

export default async function MessagesPage() {
  const { supabase, user } = await requireRole("job_seeker");
  const { conversations, loadFailed } = await listConversations(supabase, user.id, "seeker");

  return (
    <div>
      <PageHeader
        title="Messages"
        subtitle="Employers can message you here after you apply to one of their jobs."
      />
      {loadFailed ? (
        <p className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          We couldn&apos;t load your messages right now. Please try again in a minute.
        </p>
      ) : null}
      <ConversationList
        conversations={conversations}
        hrefBase="/messages"
        emptyText="No messages yet. When an employer reaches out about a job you applied to, it will show up here."
      />
    </div>
  );
}
