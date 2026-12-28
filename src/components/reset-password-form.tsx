"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export function ResetPasswordForm() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setSaving(true);
    try {
      const supabase = createClient();
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        setError(updateError.message);
        return;
      }
      // Sign out everywhere else, in case someone else knew the old password.
      await supabase.auth.signOut({ scope: "others" }).catch(() => {});
      router.push("/");
      router.refresh();
    } catch {
      setError("Couldn't save your new password. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const input = "w-full rounded-md border border-slate-300 px-3 py-2";
  return (
    <form onSubmit={handleSubmit} className="space-y-4 rounded-xl bg-white p-8 shadow-sm">
      <h1 className="text-2xl font-semibold">Choose a new password</h1>
      <div>
        <label htmlFor="password" className="mb-1 block text-sm font-medium">
          New password (at least 8 characters)
        </label>
        <input id="password" type="password" required minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={input} />
      </div>
      <div>
        <label htmlFor="confirm" className="mb-1 block text-sm font-medium">
          Type it again
        </label>
        <input id="confirm" type="password" required autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={input} />
      </div>
      {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}
      <button type="submit" disabled={saving} className="w-full rounded-md bg-slate-900 px-4 py-2 text-white disabled:opacity-50">
        {saving ? "Saving..." : "Save new password"}
      </button>
    </form>
  );
}
