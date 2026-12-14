/**
 * A cloud execution a run dispatched ends with the run's Stop. The run's `executions.submit` platform call starts work on
 * the platform (an agent host or the cloud runner) that the editor's abort cannot reach; when the person presses Stop,
 * every execution the run submitted is cancelled through the platform's own `executions.cancel`
 * (POST /api/runtime/executions/:id/cancel) — the same door the web app's Cancel uses.
 *
 * No `vscode` import: tested directly (`cloudExecutionStop.test.ts`).
 */

/** The platform tool that dispatches an execution, and the one that cancels it (`api/.../executionTools.ts`). */
export const SUBMIT_EXECUTION_TOOL = "executions.submit";
export const CANCEL_EXECUTION_TOOL = "executions.cancel";

/** The execution a submit result started: `{ execution: { id } }` (or a bare `{ id }`); none for an approval-gated submit. */
export function submittedExecutionId(result: string): number | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(result);
  } catch {
    return undefined;
  }
  if (!parsed || typeof parsed !== "object") return undefined;
  const record = parsed as { id?: unknown; execution?: { id?: unknown } | null };
  const id = record.execution && typeof record.execution === "object" ? record.execution.id : record.id;
  return typeof id === "number" && Number.isSafeInteger(id) && id > 0 ? id : undefined;
}

/**
 * After a submit returned `result`: cancel the execution it started when `signal` aborts (now, if the Stop already
 * landed while the submit was in flight). A failed cancel is reported, never swallowed.
 */
export function cancelOnStop(
  result: string,
  signal: AbortSignal | undefined,
  cancel: (id: number) => Promise<unknown>,
  report: (id: number, error: unknown) => void,
): void {
  const id = submittedExecutionId(result);
  if (id == null || !signal) return;
  const fire = (): void => void cancel(id).catch((error: unknown) => report(id, error));
  if (signal.aborted) fire();
  else signal.addEventListener("abort", fire, { once: true });
}
