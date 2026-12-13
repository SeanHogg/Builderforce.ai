/**
 * The newest host stalls of this session (bounded), kept in memory for Copy diagnostics: when, how long, and the top
 * self-time functions of the CPU profile taken around it. English on purpose, like the rest of the diagnostics.
 */

export interface RecordedStall {
  /** ISO time the stall was seen. */
  at: string;
  maxMs: number;
  /** `fn (url:line) 4200ms` entries, largest first; empty when no profile could be taken. */
  top: string[];
  /** The saved `.cpuprofile`, when one was written. */
  file?: string;
}

/** Stalls kept for the diagnostics. */
export const STALLS_REMEMBERED = 5;

const stalls: RecordedStall[] = [];

export function recordStall(stall: RecordedStall): void {
  stalls.push(stall);
  if (stalls.length > STALLS_REMEMBERED) stalls.splice(0, stalls.length - STALLS_REMEMBERED);
}

/** The stalls newest first. */
export const recentStalls = (): readonly RecordedStall[] => [...stalls].reverse();

/** Test seam: forget every recorded stall. */
export const resetStallHistory = (): void => { stalls.length = 0; };

/** `3 recent stalls: 13732ms@2026-12-13T10:00:00Z top: a (u:1) 900ms, b (u:2) 40ms file=…; …`, or "" when none. */
export function recentStallsLine(list: readonly RecordedStall[] = recentStalls()): string {
  if (list.length === 0) return "";
  const parts = list.map((s) => `${s.maxMs}ms@${s.at}${s.top.length ? ` top: ${s.top.join(", ")}` : " (no profile)"}${s.file ? ` file=${s.file}` : ""}`);
  return `${list.length} recent host stall${list.length === 1 ? "" : "s"}: ${parts.join("; ")}`;
}
