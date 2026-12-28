"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { clearLocalUserData } from "@/lib/clear-local-data";

export function DeleteAccountSection({ role }: { role: "employer" | "job_seeker" }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const removes =
    role === "employer"
      ? "your company profile and every job you've posted"
      : "your profile, resume, saved jobs, applications and reports";

  async function handleDelete(event: React.FormEvent) {
    event.preventDefault();
    setDeleting(true);
    setError(null);
    try {
      const res = await fetch("/api/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm }),
      });
      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        throw new Error(payload.error ?? "Could not delete your account.");
      }
      await clearLocalUserData();
      // replace (not push) so "Back" can't return to a page of the deleted account.
      router.replace("/");
      router.refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not delete your account.");
      setDeleting(false);
    }
  }

  return (
    <section className="mt-10 rounded-xl border border-red-200 bg-white p-5">
      <h2 className="text-base font-semibold text-red-900">Delete my account</h2>
      <p className="mt-1 text-sm text-slate-600">
        This permanently deletes your account and {removes}. It can&apos;t be undone.
        We keep a copy of any listing or message that was reported or flagged for safety.
      </p>
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mt-3 rounded-md border border-red-300 px-3 py-2 text-sm font-medium text-red-800"
        >
          Delete my account…
        </button>
      ) : (
        <form onSubmit={handleDelete} className="mt-3 space-y-3">
          <label className="block text-sm" htmlFor="confirm-delete">
            Type <strong>DELETE</strong> to confirm.
          </label>
          <input
            id="confirm-delete"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            autoComplete="off"
            className="w-full max-w-xs rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          {error ? <p className="text-sm text-red-700">{error}</p> : null}
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={confirm !== "DELETE" || deleting}
              className="rounded-md bg-red-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              {deleting ? "Deleting…" : "Permanently delete"}
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setConfirm("");
              }}
              className="rounded-md border px-3 py-2 text-sm"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
