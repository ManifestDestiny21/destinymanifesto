import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import {
  getHomePath,
  isEmployerPath,
  isProtectedPath,
  isSeekerPath,
  getUserRole,
} from "@/lib/auth/roles";
import { isAuthOutage, needsSessionCheck, requiresAuthService } from "@/lib/supabase/session-policy";

const AUTH_TIMEOUT_MS = 5000;

/** Resolve the signed-in user, reporting an outage instead of throwing or hanging. */
async function getUserSafely(
  supabase: SupabaseClient
): Promise<{ user: User | null; outage: boolean }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<"timeout">((resolve) => {
      timer = setTimeout(() => resolve("timeout"), AUTH_TIMEOUT_MS);
    });
    const result = await Promise.race([supabase.auth.getUser(), timeout]);

    if (result === "timeout") {
      console.error("[middleware] Supabase auth timed out");
      return { user: null, outage: true };
    }
    if (isAuthOutage(result.error)) {
      console.error("[middleware] Supabase auth unavailable:", result.error?.message);
      return { user: null, outage: true };
    }
    return { user: result.data.user, outage: false };
  } catch (err) {
    console.error("[middleware] Supabase auth failed:", err instanceof Error ? err.message : err);
    return { user: null, outage: true };
  } finally {
    clearTimeout(timer);
  }
}

const UNAVAILABLE_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Temporarily unavailable · Destiny Manifesto</title>
<style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f7f6f2;color:#28251d;font-family:system-ui,sans-serif;text-align:center}
main{max-width:26rem;padding:1.5rem}h1{font-size:1.5rem}p{line-height:1.6;color:#5f5e59}a{color:#01696f;font-weight:600}
</style>
</head>
<body><main>
<h1>We'll be right back</h1>
<p>Sign-in is temporarily unavailable. Nothing you've saved has been lost. Please wait a minute and refresh this page.</p>
<p><a href="/">Go to the home page</a></p>
</main></body>
</html>`;

/**
 * 503 for protected pages while auth is down; the URL stays put so a refresh
 * retries. Sent directly, because Next.js turns a rewrite's 503 into a 200,
 * which uptime monitors would read as healthy.
 */
function serviceUnavailable() {
  return new NextResponse(UNAVAILABLE_HTML, {
    status: 503,
    headers: { "Content-Type": "text/html; charset=utf-8", "Retry-After": "30", "Cache-Control": "no-store" },
  });
}

/**
 * Continue as a signed-out visitor. Hiding the session cookies from this one
 * request stops the page from asking the failing auth service all over again.
 * The browser keeps its cookies, so nobody is actually signed out.
 */
function continueSignedOut(request: NextRequest) {
  const headers = new Headers(request.headers);
  const cookies = request.cookies
    .getAll()
    .filter(({ name }) => !name.startsWith("sb-"))
    .map(({ name, value }) => `${name}=${encodeURIComponent(value)}`)
    .join("; ");
  if (cookies) headers.set("cookie", cookies);
  else headers.delete("cookie");
  return NextResponse.next({ request: { headers } });
}

export async function updateSession(request: NextRequest) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const { pathname } = request.nextUrl;

  if (!supabaseUrl || !supabaseAnonKey || !needsSessionCheck(pathname)) {
    return NextResponse.next({ request });
  }

  const response = NextResponse.next({ request });

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          request.cookies.set(name, value);
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  const { user, outage } = await getUserSafely(supabase);

  if (outage) {
    // Fail closed for private pages; let public pages load without a session.
    return requiresAuthService(pathname) ? serviceUnavailable() : continueSignedOut(request);
  }

  if (isProtectedPath(pathname) && !user) {
    const url = request.nextUrl.clone();
    url.pathname = isEmployerPath(pathname) ? "/login" : "/login";
    if (isSeekerPath(pathname)) {
      url.searchParams.set("role", "job-seeker");
    }
    return NextResponse.redirect(url);
  }

  if (user && isProtectedPath(pathname)) {
    const role = getUserRole(user);

    if (role === "employer" && isSeekerPath(pathname)) {
      const url = request.nextUrl.clone();
      url.pathname = getHomePath("employer");
      url.search = "";
      return NextResponse.redirect(url);
    }

    if (role === "job_seeker" && isEmployerPath(pathname)) {
      const url = request.nextUrl.clone();
      url.pathname = getHomePath("job_seeker");
      url.search = "";
      return NextResponse.redirect(url);
    }
  }

  return response;
}
