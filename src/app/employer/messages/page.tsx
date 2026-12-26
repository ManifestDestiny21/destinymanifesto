import Link from "next/link";
import { ConversationList } from "@/components/conversation-list";
import { requireRole } from "@/lib/auth/guards";
import { listConversations } from "@/lib/messaging/load";

export const dynamic = "force-dynamic";

export default async function EmployerMessagesPage() {
  const { supabase, user } = await requireRole("employer");
  const { conversations, loadFailed } = await listConversations(supabase, user.id, "employer");

  return (
    <main className="mx-auto min-h-screen max-w-3xl px-6 py-10">
      <Link href="/employer/dashboard" className="text-sm text-slate-500 hover:text-slate-800">
        ← Dashboard
      </Link>
      <h1 className="mt-2 mb-6 text-2xl font-bold">Messages</h1>
      {loadFailed ? (
        <p className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          Couldn&apos;t load messages right now. Please try again.
        </p>
      ) : null}
      <ConversationList
        conversations={conversations}
        hrefBase="/employer/messages"
        emptyText="No conversations yet. Open a job's applicants and choose Message to start one."
      />
    </main>
  );
}
