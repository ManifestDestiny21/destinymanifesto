const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Live listings use UUIDs; demo jobs use short ids and can't be saved or applied to. */
export function isPersistableJobId(jobId: string): boolean {
  return UUID_RE.test(jobId);
}
