/**
 * Per-folder "a VACUUM worker is running" registry (AE-G077 Phase 2). The worker holds the file's write lock for minutes; the
 * host's synchronous writes (5 s busy timeout) would block the extension host thread behind it. So reviews, index passes and L3
 * for the folder wait for ({@link vacuumSettled}) or defer behind ({@link isVacuumRunning}) a running vacuum instead of writing.
 */

const running = new Map<string, Promise<void>>();
const releases = new Map<string, () => void>();

/** Marks the folder's vacuum as running; {@link clearVacuumRunning} ends it. A second mark while one runs is ignored. */
export function markVacuumRunning(folderPath: string): void {
  if (running.has(folderPath)) return;
  running.set(folderPath, new Promise<void>((resolve) => { releases.set(folderPath, resolve); }));
}

/** Ends the folder's run (success or failure) and wakes everything waiting on it. */
export function clearVacuumRunning(folderPath: string): void {
  running.delete(folderPath);
  const release = releases.get(folderPath);
  releases.delete(folderPath);
  release?.();
}

export const isVacuumRunning = (folderPath: string): boolean => running.has(folderPath);

/** Resolves once no vacuum runs on the folder (at once when none does); never rejects. */
export async function vacuumSettled(folderPath: string): Promise<void> {
  while (running.has(folderPath)) await running.get(folderPath);
}
