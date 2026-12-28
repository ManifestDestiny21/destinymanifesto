import "server-only";

import type { User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isAuthOutage } from "@/lib/supabase/session-policy";
import { getUserRole, type UserRole } from "@/lib/auth/roles";

type ApiSession = {
  supabase: Awaited<ReturnType<typeof createClient>>;
  user: User;
};

type ApiAuthResult = { error: NextResponse } | (ApiSession & { role: UserRole });

/** Authenticate an API request. An auth outage is a 503, never "Unauthorized". */
export async function requireApiUser(): Promise<{ error: NextResponse } | ApiSession> {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (isAuthOutage(error)) {
    console.error("[api] Supabase auth unavailable:", error?.message);
    return {
      error: NextResponse.json(
        { error: "The service is temporarily unavailable. Please try again in a minute." },
        { status: 503, headers: { "Retry-After": "30" } }
      ),
    };
  }
  if (!user) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  return { supabase, user };
}

/** Authenticate an API request and require the caller to hold `expected` role. */
export async function requireApiRole(expected: UserRole): Promise<ApiAuthResult> {
  const session = await requireApiUser();
  if ("error" in session) return session;

  const role = getUserRole(session.user);
  if (role !== expected) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return { ...session, role };
}
