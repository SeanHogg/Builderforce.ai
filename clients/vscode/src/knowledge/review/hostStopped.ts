/**
 * Which roots lost their host mid-pass, as the L3 in-flight sentinel said at this session's start (`l3SentinelRecovery.ts`): the
 * sentinel is written before an L3 pass and cleared when it ends, so one still there means the PREVIOUS extension host died
 * during that pass. A review run record left `running` by that host is read back as `interrupted` with the cause `host-stopped`
 * (`reviewRunStore.ts`) when its root is here and the host died after the record's last update.
 *
 * Pure data, no imports: the run store reads it without the editor.
 */

/** A root's leftover sentinel: when its L3 pass started. */
const stopped = new Map<string, number>();

/** The previous host died during a pass of `rootId` that started at `startedAt`. */
export function noteHostStopped(rootId: string, startedAt: number): void {
  stopped.set(rootId, startedAt);
}

/**
 * Whether a run of `rootId` last updated at `updatedAt` was cut off by a host that died. A sub-folder root id
 * (`<folder root id>:<rel>`) is held by its folder's sentinel too. The run must have been updating when the pass began or
 * after (a record that stopped updating before the pass started was cut off by something else).
 */
export function wasHostStopped(rootId: string, updatedAt: number): boolean {
  for (const [id, startedAt] of stopped) {
    if ((rootId === id || rootId.startsWith(`${id}:`)) && updatedAt >= startedAt) return true;
  }
  return false;
}

/** Forgets every note (tests). */
export function forgetHostStopped(): void {
  stopped.clear();
}
