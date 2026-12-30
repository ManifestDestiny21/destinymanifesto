import "server-only";

import { NextResponse } from "next/server";

/**
 * Log the real error on the server and return a generic message to the client,
 * so database/schema details never reach the browser.
 */
export function serverError(
  context: string,
  error: unknown,
  message = "Something went wrong. Please try again.",
  status = 400
): NextResponse {
  const detail = error instanceof Error ? error.message : (error as { message?: string })?.message;
  // Raised by the enforce_write_limit() database trigger.
  if ((error as { code?: string } | null)?.code === "PT429") {
    return NextResponse.json(
      { error: "Too many requests. Please wait a bit and try again." },
      { status: 429, headers: { "Retry-After": "3600" } }
    );
  }
  console.error(`[api] ${context}:`, detail ?? error);
  return NextResponse.json({ error: message }, { status });
}
