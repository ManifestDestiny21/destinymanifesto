/**
 * With email confirmation on, there's no session right after signup, so the
 * profile can't be saved yet. Keep it on this device until the user comes back
 * through the emailed link. Removed once saved, on logout (see
 * clear-local-data.ts), or after a day. Never contains the password.
 */
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const PREFIX = "dm-signup-";

export function savePendingSignup(userId: string, details: Record<string, unknown>, now = Date.now()): void {
  try {
    window.localStorage.setItem(PREFIX + userId, JSON.stringify({ savedAt: now, details }));
  } catch {
    // Storage can be unavailable; the user can still fill in their profile later.
  }
}

export function readPendingSignup(userId: string, now = Date.now()): Record<string, unknown> | null {
  try {
    const raw = window.localStorage.getItem(PREFIX + userId);
    if (!raw) return null;
    const { savedAt, details } = JSON.parse(raw) as { savedAt: number; details: Record<string, unknown> };
    if (now - savedAt > MAX_AGE_MS) {
      clearPendingSignup(userId);
      return null;
    }
    return details;
  } catch {
    return null;
  }
}

export function clearPendingSignup(userId: string): void {
  try {
    window.localStorage.removeItem(PREFIX + userId);
  } catch {
    // Best effort.
  }
}
