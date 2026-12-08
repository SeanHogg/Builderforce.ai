/**
 * An element that the page's own CSP blocked is reported twice by the preview: once as a CSP violation (directive + origin) and
 * once as a "Failed to load script https://…" console error (the element's `error` event). The first is the better line (it names
 * the cause), so the second is dropped when a violation for the same origin was recorded a moment before.
 */

/** How long after a CSP violation a load failure for the same origin counts as the same event. */
export const CSP_LOAD_DEDUPE_MS = 2_000;

/** The line the runtime's diagnostics script posts for a failed subresource load. */
const LOAD_FAILURE = /^Failed to load \w+ (\S+)$/;

/** The origin a "Failed to load …" console line names, or undefined when the text is anything else. */
export function loadFailureOrigin(text: string): string | undefined {
  const url = LOAD_FAILURE.exec(text)?.[1];
  if (!url) return undefined;
  try {
    return new URL(url).origin;
  } catch {
    return undefined;
  }
}

export interface CspLoadDedupe {
  /** A CSP violation blocked `origin` now. */
  noteViolation(origin: string): void;
  /** Whether this console text is a load failure that a recent CSP violation already explains. */
  isDuplicate(text: string): boolean;
}

export function createCspLoadDedupe(now: () => number = Date.now): CspLoadDedupe {
  const recent = new Map<string, number>();
  return {
    noteViolation(origin) {
      const at = now();
      recent.set(origin, at);
      for (const [key, seen] of recent) if (at - seen > CSP_LOAD_DEDUPE_MS) recent.delete(key); // bounded: only the last 2 s are kept
    },
    isDuplicate(text) {
      const origin = loadFailureOrigin(text);
      const seen = origin === undefined ? undefined : recent.get(origin);
      return seen !== undefined && now() - seen <= CSP_LOAD_DEDUPE_MS;
    },
  };
}
