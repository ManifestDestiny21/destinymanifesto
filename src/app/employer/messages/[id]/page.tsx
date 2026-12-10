import Link from "next/link";
import { notFound } from "next/navigation";
import { ConversationThread } from "@/components/conversation-thread";
import { requireRole } from "@/lib/auth/guards";
import { loadThread } from "@/lib/messaging/load";
import { isApprovedEmployer } from "@/lib/messaging/server";
import { isUuid } from "@/lib/validation";

export const dynamic = "force-dynamic";

export default async function EmployerConversationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const { supabase, user } = await requireRole("employer");
  const [thread, approved] = await Promise.all([
    loadThread(supabase, user.id, id),
    isApprovedEmployer(supabase, user.id),
  ]);
  if (!thread || thread.conversation.employer_id !== user.id) notFound();

  return (
    <main className="mx-auto min-h-screen max-w-3xl px-6 py-10">
      <div className="flex gap-4 text-sm">
        <Link href="/employer/messages" className="text-slate-500 hover:text-slate-800">
          ← All messages
        </Link>
        <Link
          href={`/employer/jobs/${thread.conversation.job_id}/applicants`}
          className="text-slate-500 hover:text-slate-800"
        >
          Applicants for this job
        </Link>
      </div>
      <h1 className="mt-2 text-2xl font-bold">{thread.counterpart}</h1>
      <p className="mb-6 text-slate-600">About: {thread.jobTitle}</p>
      <ConversationThread
        conversationId={thread.conversation.id}
        viewerId={user.id}
        viewerSide="employer"
        counterpart={thread.counterpart}
        messages={thread.messages}
        blocked={thread.conversation.blocked_by_seeker}
        sendDisabledReason={approved ? null : "Messaging is paused while your company isn't approved."}
      />
    </main>
  );
}
