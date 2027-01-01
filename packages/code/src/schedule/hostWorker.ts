/**
 * THE ONE SEAM between a package that computes in a web worker and the host that has to start it. A package says how its worker is
 * started by default, and is only asked where there are workers; a host that may not do it that way (a VS Code webview) hands in its own.
 * The `new Worker(…)` itself stays in the package, behind a `typeof window` test, where a bundler finds it.
 */

/** The slice of a Worker its client uses, so a test can hand in a fake. */
export interface HostWorker<In, Out, Transfer = ArrayBuffer> {
  postMessage(message: In, transfer?: Transfer[]): void;
  terminate(): void;
  onmessage: ((event: { data: Out }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  /** A reply that could not be deserialised. Optional on a fake. */
  onmessageerror?: ((event: unknown) => void) | null;
}

export interface WorkerSeam<Worker> {
  /** Starts a worker as the host says, else as the package does: null where this runtime has none. Throws when there is one that cannot be started. */
  spawn(): Worker | null;
  /** How the host starts it from now on; null is the package's own way again. */
  set(spawn: (() => Worker | null) | null): void;
}

/** `own`: the package's way, never called in a runtime without `Worker`. A host's way is always asked, as it may need none. */
export function workerSeam<Worker>(own: () => Worker | null): WorkerSeam<Worker> {
  let override: (() => Worker | null) | null = null;
  return {
    spawn: () => {
      if (override) return override();
      return (globalThis as { Worker?: unknown }).Worker === undefined ? null : own();
    },
    set: (spawn) => { override = spawn; },
  };
}

/** How deep an answer's typed arrays may lie when its sender does not say. */
const USUAL_DEPTH = 3;

/** The ArrayBuffers inside a message, so its sender can hand them over instead of copying them. Looks only where typed arrays live (shallow objects and arrays of objects). */
export function transferablesOf(value: unknown, maxDepth = USUAL_DEPTH): ArrayBuffer[] {
  const found = new Set<ArrayBuffer>();
  const visit = (v: unknown, depth: number): void => {
    if (v === null || typeof v !== 'object') return;
    if (v instanceof ArrayBuffer) { found.add(v); return; }
    if (ArrayBuffer.isView(v)) { if (v.buffer instanceof ArrayBuffer) found.add(v.buffer); return; }
    if (depth >= maxDepth || v instanceof Map || v instanceof Set) return;
    if (Array.isArray(v)) {
      // An array of strings or numbers holds no buffers: do not walk 20,000 of them to find out.
      if (v.length > 0 && typeof v[0] === 'object' && v[0] !== null) for (const item of v) visit(item, depth + 1);
      return;
    }
    for (const item of Object.values(v)) visit(item, depth + 1);
  };
  visit(value, 0);
  return [...found];
}
