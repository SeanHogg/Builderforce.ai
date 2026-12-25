/**
 * The training panel's log lines. A run writes one line per step, streamed chunk or memory sequence for
 * as long as it lasts, and every line re-renders the list, so the panel keeps the newest
 * {@link MAX_LOG_LINES}: adding a line costs the same however long the run has been going.
 */
export const MAX_LOG_LINES = 1_000;

/** `lines` with `line` added, the oldest dropped past {@link MAX_LOG_LINES}. */
export function withLogLine(lines: readonly string[], line: string): string[] {
  return [...lines.slice(Math.max(0, lines.length + 1 - MAX_LOG_LINES)), line];
}
