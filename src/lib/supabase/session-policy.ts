import { isProtectedPath } from "@/lib/auth/roles";

/** Reached from an emailed link, which signs the user in. Useless without a session. */
const RESET_PASSWORD_PATH = "/reset-password";

/** Pages outside the private areas that still look at the session. */
const SESSION_AWARE_PATHS = new Set(["/", "/login", "/signup", "/admin", RESET_PASSWORD_PATH]);

/**
 * Only these requests pay for a Supabase round trip in middleware. Static pages,
 * the service worker, the manifest and API routes (which check the session
 * themselves) skip it, so a Supabase slowdown can't take them down.
 */
export function needsSessionCheck(pathname: string): boolean {
  return isProtectedPath(pathname) || SESSION_AWARE_PATHS.has(pathname);
}

/** Pages that should say "temporarily unavailable" during an outage, not act signed out. */
export function requiresAuthService(pathname: string): boolean {
  return isProtectedPath(pathname) || pathname === RESET_PASSWORD_PATH;
}

/**
 * True when the auth error means Supabase couldn't be reached or is failing,
 * as opposed to the normal "no session" / "expired token" cases.
 */
export function isAuthOutage(error: { name?: string; status?: number } | null | undefined): boolean {
  if (!error) return false;
  if (error.name === "AuthRetryableFetchError") return true;
  return typeof error.status === "number" && error.status >= 500;
}
