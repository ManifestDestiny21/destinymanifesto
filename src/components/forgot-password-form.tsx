"use client";

import { useState } from "react";
import { authCallbackUrl } from "@/lib/auth/email-links";
import { createClient } from "@/lib/supabase/client";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setState("sending");
    setError(null);
    try {
      const { error: resetError } = await createClient().auth.resetPasswordForEmail(email, {
        redirectTo: authCallbackUrl(window.location.origin, "/reset-password"),
      });
      if (resetError) throw resetError;
      setState("sent");
    } catch {
      setState("idle");
      setError("We couldn't send the email. Please wait a minute and try again.");
    }
  }

  if (state === "sent") {
    // Same message whether or not the account exists, so this can't be used to
    // find out who has signed up.
    return (
      <div className="rounded-xl bg-white p-8 shadow-sm" role="status">
        <h1 className="text-2xl font-semibold">Check your email</h1>
        <p className="mt-3 text-sm text-slate-600">
          If there&apos;s an account for <strong>{email}</strong>, we&apos;ve sent a link to choose
          a new password. Open it in this same browser. It can take a few minutes, so check your
          spam folder too.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 rounded-xl bg-white p-8 shadow-sm">
      <h1 className="text-2xl font-semibold">Forgot your password?</h1>
      <p className="text-sm text-slate-600">
        Enter your email and we&apos;ll send you a link to choose a new one.
      </p>
      <div>
        <label htmlFor="email" className="mb-1 block text-sm font-medium">
          Email
        </label>
        <input
          id="email"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="w-full rounded-md border border-slate-300 px-3 py-2"
        />
      </div>
      {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}
      <button
        type="submit"
        disabled={state === "sending"}
        className="w-full rounded-md bg-slate-900 px-4 py-2 text-white disabled:opacity-50"
      >
        {state === "sending" ? "Sending..." : "Send reset link"}
      </button>
    </form>
  );
}
