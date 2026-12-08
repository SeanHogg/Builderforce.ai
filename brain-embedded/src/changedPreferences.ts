/**
 * The keys of `next` whose value differs from `saved` — what a preference writer sends.
 * The account preference is ONE store several surfaces write (the Brain panel, the
 * Canvas, a second tab, the VS Code extension); a writer that sends only what IT
 * changed can never overwrite another surface's newer value with a stale one.
 */
export function changedPreferences<T extends object>(saved: T, next: T): Partial<T> {
  const patch: Partial<T> = {};
  for (const key of Object.keys(next) as Array<keyof T>) {
    if (JSON.stringify(saved[key]) !== JSON.stringify(next[key])) patch[key] = next[key];
  }
  return patch;
}
