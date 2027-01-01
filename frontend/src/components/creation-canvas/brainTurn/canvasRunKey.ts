/**
 * The run-store key a canvas session's Brain turns run under (the shared `startRun`). One
 * key per session: the dock, the Chat lens and the Brain Object all
 * observe — and Stop, and approve — the same run, which outlives whichever of them
 * started it.
 */
export function canvasRunKey(sessionId: string): string {
  return `canvas:${sessionId}`;
}
