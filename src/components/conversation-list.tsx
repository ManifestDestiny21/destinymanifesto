import Link from "next/link";
import type { ConversationSummary } from "@/lib/messaging/load";

export function ConversationList({
  conversations,
  hrefBase,
  emptyText,
}: {
  conversations: ConversationSummary[];
  hrefBase: string;
  emptyText: string;
}) {
  if (!conversations.length) {
    return <p className="rounded-xl bg-white p-4 text-sm text-slate-600 shadow-sm">{emptyText}</p>;
  }

  return (
    <ul className="space-y-2">
      {conversations.map((c) => (
        <li key={c.id}>
          <Link
            href={`${hrefBase}/${c.id}`}
            className={`block rounded-xl border bg-white p-4 shadow-sm hover:border-[#01696f]/40 ${
              c.unread ? "border-[#01696f]/40" : "border-transparent"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold">{c.counterpart}</p>
              {c.unread ? (
                <span className="rounded-full bg-[#01696f] px-2 py-0.5 text-[11px] font-semibold text-white">
                  New
                </span>
              ) : null}
            </div>
            <p className="text-sm text-slate-600">{c.jobTitle}</p>
            <p className="mt-1 text-xs text-slate-400">
              {c.blocked ? "Blocked · " : ""}
              {c.lastMessageAt ? new Date(c.lastMessageAt).toLocaleString() : "No messages yet"}
            </p>
          </Link>
        </li>
      ))}
    </ul>
  );
}
