"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { SCAM_SIGNAL_LABELS, type ScamSignal } from "@/lib/messaging/scam-signals";

type Message = {
  id: string;
  sender_id: string;
  body: string;
  flagged: boolean;
  flag_reasons: string[];
  created_at: string;
};

type Props = {
  conversationId: string;
  viewerId: string;
  viewerSide: "employer" | "seeker";
  counterpart: string;
  messages: Message[];
  blocked: boolean;
  /** Set when the viewer can't send (e.g. employer not approved). */
  sendDisabledReason?: string | null;
};

const REFRESH_MS = 20_000;

const REPORT_REASONS = [
  { value: "scam", label: "Looks like a scam" },
  { value: "asks_for_money", label: "Asks me for money" },
  { value: "personal_info", label: "Asks for bank, card or SSN details" },
  { value: "harassment", label: "Harassment or inappropriate" },
  { value: "other", label: "Something else" },
] as const;

export function ConversationThread({
  conversationId,
  viewerId,
  viewerSide,
  counterpart,
  messages,
  blocked,
  sendDisabledReason,
}: Props) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blocking, setBlocking] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  // Light polling while the tab is visible, so new replies show up.
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [router]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  async function send(event: React.FormEvent) {
    event.preventDefault();
    if (!body.trim()) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch(`/api/conversations/${conversationId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.error ?? "Could not send your message.");
      setBody("");
      router.refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not send your message.");
    } finally {
      setSending(false);
    }
  }

  async function toggleBlock() {
    const next = !blocked;
    if (next && !window.confirm(`Block ${counterpart}? They won't be able to message you about this job.`)) {
      return;
    }
    setBlocking(true);
    setError(null);
    try {
      const res = await fetch(`/api/conversations/${conversationId}/block`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ blocked: next }),
      });
      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        throw new Error(payload.error ?? "Could not update.");
      }
      router.refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not update.");
    } finally {
      setBlocking(false);
    }
  }

  const cannotSend = blocked || Boolean(sendDisabledReason);

  return (
    <div className="space-y-4">
      {viewerSide === "seeker" ? (
        <p className="rounded-xl border border-[#964219]/25 bg-[#964219]/5 px-3 py-2 text-xs leading-relaxed">
          <strong>Stay safe:</strong> real employers never ask you to pay a fee, buy equipment,
          deposit a check, or share bank, card or Social Security details over chat. Keep the
          conversation here and report anything that feels off.
        </p>
      ) : null}

      <div className="space-y-3" aria-live="polite">
        {messages.length === 0 ? (
          <p className="text-sm text-slate-500">No messages yet.</p>
        ) : (
          messages.map((message) => {
            const mine = message.sender_id === viewerId;
            return (
              <div key={message.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                <div className="max-w-[85%] space-y-1">
                  {!mine && message.flagged ? <ScamWarning reasons={message.flag_reasons} /> : null}
                  <div
                    className={`whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm ${
                      mine ? "bg-[#01696f] text-white" : "border border-slate-200 bg-white"
                    }`}
                  >
                    {message.body}
                  </div>
                  <div className={`flex items-center gap-2 text-[11px] text-slate-400 ${mine ? "justify-end" : ""}`}>
                    <time dateTime={message.created_at}>
                      {new Date(message.created_at).toLocaleString(undefined, {
                        month: "short",
                        day: "numeric",
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </time>
                    {!mine ? <ReportMessage messageId={message.id} /> : null}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {blocked ? (
        <p className="rounded-xl bg-slate-100 px-3 py-2 text-sm text-slate-700">
          {viewerSide === "seeker"
            ? `You blocked ${counterpart}. They can't message you about this job.`
            : "This applicant has closed the conversation."}
        </p>
      ) : null}
      {sendDisabledReason ? (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">{sendDisabledReason}</p>
      ) : null}

      <form onSubmit={send} className="space-y-2">
        <label htmlFor="message-body" className="sr-only">
          Message
        </label>
        <textarea
          id="message-body"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          maxLength={4000}
          rows={3}
          disabled={cannotSend}
          placeholder={cannotSend ? "Messaging is closed" : `Message ${counterpart}…`}
          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
        />
        {error ? <p className="text-sm text-red-700">{error}</p> : null}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {viewerSide === "seeker" ? (
            <button
              type="button"
              onClick={toggleBlock}
              disabled={blocking}
              className="text-xs font-medium text-slate-600 underline underline-offset-2"
            >
              {blocked ? "Unblock" : `Block ${counterpart}`}
            </button>
          ) : (
            <span />
          )}
          <button
            type="submit"
            disabled={cannotSend || sending || !body.trim()}
            className="rounded-xl bg-[#01696f] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {sending ? "Sending…" : "Send"}
          </button>
        </div>
      </form>
    </div>
  );
}

function ScamWarning({ reasons }: { reasons: string[] }) {
  const labels = reasons
    .map((reason) => SCAM_SIGNAL_LABELS[reason as ScamSignal])
    .filter(Boolean);
  return (
    <div role="alert" className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-900">
      <p className="font-semibold">⚠ This message may be a scam.</p>
      {labels.length ? <p className="mt-0.5">{labels.join(" · ")}</p> : null}
      <p className="mt-0.5">
        Don&apos;t send money, gift cards or personal details. We&apos;ve flagged it for review.
      </p>
    </div>
  );
}

function ReportMessage({ messageId }: { messageId: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string>(REPORT_REASONS[0].value);
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");

  async function submit() {
    setState("sending");
    try {
      const res = await fetch("/api/message-reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message_id: messageId, reason }),
      });
      setState(res.ok ? "sent" : "error");
      if (res.ok) setOpen(false);
    } catch {
      setState("error");
    }
  }

  if (state === "sent") return <span className="text-[#437a22]">Reported</span>;
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="underline underline-offset-2">
        Report
      </button>
    );
  }
  return (
    <span className="inline-flex items-center gap-1">
      <select
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        className="rounded border border-slate-300 px-1 py-0.5 text-[11px] text-slate-700"
        aria-label="Reason"
      >
        {REPORT_REASONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <button type="button" onClick={submit} disabled={state === "sending"} className="font-semibold text-red-700">
        Send
      </button>
      <button type="button" onClick={() => setOpen(false)}>
        Cancel
      </button>
      {state === "error" ? <span className="text-red-700">Failed</span> : null}
    </span>
  );
}
