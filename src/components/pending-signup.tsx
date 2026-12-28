"use client";

import { useEffect } from "react";
import { clearPendingSignup, readPendingSignup } from "@/lib/pending-signup";
import { clearOnboardingDraft } from "@/lib/user-profile";

/** Saves the signup details that were waiting for email confirmation, then reloads with them. */
export function PendingSignup({ userId }: { userId: string }) {
  useEffect(() => {
    const details = readPendingSignup(userId);
    if (!details) return;

    fetch("/api/user-profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(details),
    })
      .then((res) => {
        // On a failure, keep the details and try again on the next visit.
        if (!res.ok) return;
        clearPendingSignup(userId);
        clearOnboardingDraft(userId);
        window.location.reload();
      })
      .catch(() => {});
  }, [userId]);

  return null;
}
