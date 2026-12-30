import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getHomePath, getUserRole, isSeekerPath } from "@/lib/auth/roles";
import { safeRedirectPath } from "@/lib/auth/safe-redirect";

/**
 * Redirect by path only. `request.url` can carry the server's internal host
 * instead of the visitor's, which would send them to a site without their session.
 */
function redirectTo(path: string) {
  return new NextResponse(null, { status: 307, headers: { Location: path } });
}

/** Landing point for emailed links (confirm email, reset password). */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const next = safeRedirectPath(searchParams.get("next"));

  if (code) {
    const supabase = await createClient();
    const { data } = await supabase.auth.exchangeCodeForSession(code);

    if (data.user) {
      const role = getUserRole(data.user);
      const destination = next ?? (role ? getHomePath(role) : "/");
      return redirectTo(destination);
    }
  }

  // The link expired, was already used, or was opened in another browser.
  if (next === "/reset-password") {
    return redirectTo("/forgot-password?expired=1");
  }
  const isSeeker = next !== null && isSeekerPath(next);
  return redirectTo(isSeeker ? "/login?role=job-seeker&notice=link" : "/login?notice=link");
}
