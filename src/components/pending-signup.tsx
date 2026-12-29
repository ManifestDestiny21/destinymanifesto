"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { clearPendingSignup, readPendingSignup } from "@/lib/pending-signup";

type Props = { userId: string; children: React.ReactNode };

const noSubscription = () => () => {};

/**
 * Saves the signup details that were waiting for email confirmation, then
 * reloads with them. Onboarding stays hidden until that finishes, so nobody can
 * type something that the save or the reload would throw away.
 */
export function PendingSignup({ userId, children }: Props) {
  // `null` while rendering on the server, where localStorage can't be read.
  const pending = useSyncExternalStore(
    noSubscription,
    () => readPendingSignup(userId) !== null,
    () => null
  );
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const details = readPendingSignup(userId);
    if (!details) return;

    fetch("/api/user-profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(details),
      signal: AbortSignal.timeout(15_000),
    })
      .then((res) => {
        if (!res.ok) throw new Error(`Saving signup details failed (${res.status})`);
        clearPendingSignup(userId);
        window.location.reload();
      })
      // Keep the details and try again on the next visit.
      .catch(() => setFailed(true));
  }, [userId]);

  if (pending === false || failed) return children;
  return (
    <p role="status" className="mx-auto max-w-lg px-6 py-12 text-sm text-[#7a7974]">
      Getting your profile ready...
    </p>
  );
}
