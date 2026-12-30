/** Where emailed links return to. These URLs must be allowed in Supabase (see README). */
export function authCallbackUrl(origin: string, next: "/onboarding" | "/profile" | "/reset-password"): string {
  return `${origin}/auth/callback?next=${encodeURIComponent(next)}`;
}
