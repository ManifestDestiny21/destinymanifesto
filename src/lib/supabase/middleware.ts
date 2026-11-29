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
import { isAuthOutage, needsSessionCheck } from "@/lib/supabase/session-policy";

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

/** 503 for protected pages while auth is down; the URL stays put so a refresh retries. */
function serviceUnavailable(request: NextRequest) {
  return NextResponse.rewrite(new URL("/service-unavailable", request.url), {
    status: 503,
    headers: { "Retry-After": "30", "Cache-Control": "no-store" },
  });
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
    return isProtectedPath(pathname) ? serviceUnavailable(request) : response;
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
