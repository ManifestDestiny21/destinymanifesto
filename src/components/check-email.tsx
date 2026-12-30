"use client";

import { useState } from "react";
import { authCallbackUrl } from "@/lib/auth/email-links";
import { createClient } from "@/lib/supabase/client";

type Props = { email: string; next: "/onboarding" | "/profile"; children?: React.ReactNode };

/** Resends the confirmation email. */
export function ResendConfirmation({ email, next }: { email: string; next: Props["next"] }) {
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle");

  async function resend() {
    setState("sending");
    try {
      const { error } = await createClient().auth.resend({
        type: "signup",
        email,
        options: { emailRedirectTo: authCallbackUrl(window.location.origin, next) },
      });
      setState(error ? "failed" : "sent");
    } catch {
      setState("failed");
    }
  }

  return (
    <div className="text-sm" aria-live="polite">
      <button
        type="button"
        onClick={resend}
        disabled={state === "sending"}
        className="font-medium text-[#1570ef] hover:underline disabled:opacity-50"
      >
        {state === "sending" ? "Sending..." : "Send the confirmation email again"}
      </button>
      {state === "sent" ? <p className="mt-1 text-green-700">Sent. It can take a few minutes.</p> : null}
      {state === "failed" ? (
        <p className="mt-1 text-red-600">Couldn&apos;t send it. Please wait a minute and try again.</p>
      ) : null}
    </div>
  );
}

export function CheckEmail({ email, next, children }: Props) {
  return (
    <div className="mx-auto w-full max-w-md space-y-4 rounded-xl bg-white p-8 shadow-sm" role="status">
      <h1 className="text-2xl font-semibold">Check your email</h1>
      <p className="text-sm text-slate-600">
        We sent a link to <strong>{email}</strong>. Open it to confirm your address and finish
        setting up your account.
      </p>
      {children}
      <p className="text-sm text-slate-600">
        Nothing there? Check your spam folder. If you already have an account, sign in instead.
      </p>
      <ResendConfirmation email={email} next={next} />
    </div>
  );
}
