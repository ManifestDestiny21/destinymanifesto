"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

const STATUSES = [
  { value: "applied", label: "New" },
  { value: "interview", label: "Interview" },
  { value: "offer", label: "Offer" },
  { value: "closed", label: "Closed" },
] as const;

type Props = {
  applicationId: string;
  status: string;
  conversationId: string | null;
  canMessage: boolean;
};

export function ApplicantActions({ applicationId, status, conversationId, canMessage }: Props) {
  const router = useRouter();
  const [current, setCurrent] = useState(status);
  const [busy, setBusy] = useState<"status" | "message" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function changeStatus(next: string) {
    const previous = current;
    setCurrent(next);
    setBusy("status");
    setError(null);
    try {
      const res = await fetch(`/api/employer/applications/${applicationId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        throw new Error(payload.error ?? "Could not update.");
      }
      router.refresh();
    } catch (err: unknown) {
      setCurrent(previous);
      setError(err instanceof Error ? err.message : "Could not update.");
    } finally {
      setBusy(null);
    }
  }

  async function openConversation() {
    if (conversationId) {
      router.push(`/employer/messages/${conversationId}`);
      return;
    }
    setBusy("message");
    setError(null);
    try {
      const res = await fetch("/api/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ application_id: applicationId }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.error ?? "Could not start a conversation.");
      router.push(`/employer/messages/${payload.id}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not start a conversation.");
      setBusy(null);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-xs text-slate-500" htmlFor={`status-${applicationId}`}>
          Status
        </label>
        <select
          id={`status-${applicationId}`}
          value={current}
          disabled={busy === "status"}
          onChange={(e) => changeStatus(e.target.value)}
          className="rounded-md border border-slate-300 px-2 py-1 text-sm"
        >
          {STATUSES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={openConversation}
          disabled={!canMessage || busy === "message"}
          title={canMessage ? undefined : "Messaging opens once your company is approved."}
          className="rounded-md bg-slate-900 px-3 py-1.5 text-sm text-white disabled:opacity-50"
        >
          {conversationId ? "Open messages" : busy === "message" ? "Starting…" : "Message"}
        </button>
      </div>
      {error ? <p className="text-xs text-red-700">{error}</p> : null}
    </div>
  );
}
