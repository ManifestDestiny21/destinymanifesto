/** Longest a server request waits for a single Supabase call before giving up. */
export const SUPABASE_TIMEOUT_MS = 6000;

/**
 * fetch() that gives up after `timeoutMs`, so a hung database shows an error
 * instead of leaving the page loading forever. Any signal passed by the caller
 * still works.
 */
export function fetchWithTimeout(timeoutMs = SUPABASE_TIMEOUT_MS): typeof fetch {
  return (input, init) => {
    const timeout = AbortSignal.timeout(timeoutMs);
    const signal = init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
    return fetch(input, { ...init, signal });
  };
}
