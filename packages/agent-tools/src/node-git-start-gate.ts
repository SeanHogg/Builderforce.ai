/**
 * node-git-start-gate.ts — THE git start gate (DEFER-G023), its own module and export subpath so a host imports it without
 * the history runner (and a test that mocks `node-git-history` does not take the gate away from the modules that start git).
 * Node-only (`setImmediate`).
 */

/**
 * Each git process starts on its OWN turn of the event loop. Spawning a process costs the host thread several milliseconds
 * of synchronous work (more on Windows), so three `execFile("git")` started in one tick (a `Promise.all`) were one 68 ms
 * block of the extension host. Through the gate a waiter is released per turn (`setImmediate`, a check-phase callback,
 * schedules the next release, which therefore runs on the NEXT loop iteration), so timers, I/O and input run between two
 * starts. Only the START is serialised: the processes still run concurrently. `turn` is injectable for tests.
 */
export function createGitStartGate(turn: (release: () => void) => void = (release) => { setImmediate(release); }): () => Promise<void> {
  const waiting: Array<() => void> = [];
  let pumping = false;
  const pump = (): void => {
    waiting.shift()?.();
    if (waiting.length > 0) turn(pump);
    else pumping = false;
  };
  return () => new Promise<void>((resolve) => {
    waiting.push(resolve);
    if (!pumping) { pumping = true; turn(pump); }
  });
}

/** The process's ONE gate: every git start in the host (the shared runner, the streaming log, and the hosts' own git spawns) awaits it. */
export const gitStartTurn = createGitStartGate();
