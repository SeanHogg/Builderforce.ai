/**
 * runServerStamps — the facts only the SERVER writes onto a run's payload: where it landed (the
 * executor), what served its sandbox, and that the orphan reaper already re-queued it.
 */
import { payloadObject, readPayload } from './runPayloadReaders';
import type { CloudExecutor } from './cloudSurfaceRouting';

/** Keys only the dispatch path may write: where a run landed. (The admission stamp is a COLUMN, never a payload key.) */
export const SERVER_STAMPED_KEYS = ['executor'] as const;

/**
 * A run payload without the keys only the server stamps (`executor`). A
 * client- or prior-run-supplied value would otherwise ride into a new run claiming a landing
 * it never had; dispatch re-stamps the real one.
 */
export function stripAdmissionStamps(payload: string | undefined): string | undefined {
  if (!payload) return payload;
  let obj: unknown;
  try { obj = JSON.parse(payload); } catch { return payload; }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return payload;
  const record = obj as Record<string, unknown>;
  if (!SERVER_STAMPED_KEYS.some((key) => key in record)) return payload;
  for (const key of SERVER_STAMPED_KEYS) delete record[key];
  return JSON.stringify(record);
}

/**
 * Stamp a one-time "the orphan reaper re-queued this run on the durable executor"
 * flag into the execution payload. The reaper reads {@link wasReaperRequeued} on
 * the NEXT sweep: a run already carrying the flag is failed (not re-dispatched
 * again), so a stuck run gets at most one durable retry — never an infinite loop.
 */
export function markReaperRequeued(payload: string | null | undefined): string {
  return JSON.stringify({ ...payloadObject(payload), reaperRequeued: true });
}

/** True if a run has already been re-queued once by the reaper (see {@link markReaperRequeued}). */
export function wasReaperRequeued(payload: string | null | undefined): boolean {
  return readPayload(payload, (p) => p.reaperRequeued === true, false);
}

/**
 * The cloud executor a run actually landed on, parsed off its execution payload
 * (stamped by dispatch once `chooseCloudExecutor` decides). It must round-trip
 * every value {@link withExecutor} can stamp.
 *
 * It recognised only two for a long time, and both of the things that read the third
 * were silently dead as a result:
 *   • `githubActionsReconcile` SQL-prefilters on `"executor":"github_actions"` and then
 *     filters the rows through this function, described there as "what actually decides".
 *     It threw every candidate away, so the Actions reconcile sweep returned zero rows
 *     on every pass and an Actions run that never started was never reconciled.
 *   • `cloudSilenceCeilingMs` has an explicit `'github_actions'` branch giving that
 *     surface a 20-minute ceiling instead of the long-lived 5 minutes, precisely because
 *     a queued GitHub runner can legitimately sit silent for minutes before it starts.
 *     Falling through to `undefined` gave those runs the 5-minute ceiling, so the reaper
 *     could orphan a healthy queued run.
 *
 * An unrecognized value — including `'worker'` on a payload stamped before the
 * in-request Worker executor was removed — still parses as undefined, which the ceiling
 * helper treats as long-lived, so a live run is never reaped prematurely. */
export function parseExecutor(payload: string | null | undefined): CloudExecutor | undefined {
  return readPayload(payload, (p) => {
    // `container` is legacy (a container once ran its own loop); it ran — and resumes —
    // as the one cloud runtime.
    if (p.executor === 'container') return 'durable';
    return p.executor === 'durable' || p.executor === 'github_actions' ? p.executor : undefined;
  }, undefined);
}

/** Stamp the resolved cloud executor into the execution payload so the orphan
 *  detectors can measure it against the right silence ceiling. Idempotent (re-stamps
 *  overwrite). Returns the payload unchanged shape with `executor` set. */
export function withExecutor(payload: string | null | undefined, executor: CloudExecutor): string {
  return JSON.stringify({ ...payloadObject(payload), executor });
}

/**
 * What served a cloud run's shell and working tree, stamped on its payload by the
 * durable runner once its prep tick decides (`sandbox/runSandboxHost.ts`): `container`,
 * `actions`, or `none` (no container bound, no clonable repo, or it could not open — the
 * run then edited over the git API and could not build or test). The executor alone no
 * longer says, because every cloud run is the same durable executor.
 */
type RunSandboxStamp = 'container' | 'actions' | 'none';

export function withRunSandbox(payload: string | null | undefined, sandbox: RunSandboxStamp): string {
  return JSON.stringify({ ...payloadObject(payload), sandbox });
}

/** The stamp off a payload, or undefined for a run that predates it. */
export function parseRunSandbox(payload: string | null | undefined): RunSandboxStamp | undefined {
  return readPayload(payload, (p) => (p.sandbox === 'container' || p.sandbox === 'actions' || p.sandbox === 'none' ? p.sandbox : undefined), undefined);
}
