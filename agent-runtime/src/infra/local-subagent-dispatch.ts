/**
 * The ONE "run a task locally as a subagent and wait for it" implementation.
 *
 * spawnSubagentDirect (fire-and-forget) + local-result-broker (await the
 * lifecycle end) + the status mapping live here, once. Both local transports
 * (`LocalAgentTransport` for the orchestrator, `LocalTransportAdapter` for the
 * task-engine transport) are thin bindings over `dispatchLocalSubagent`.
 *
 * Status mapping:
 *   - spawn not "accepted"            → failed (spawn error text)
 *   - awaitResult throws (timeout/IPC) → failed (we never saw the result, so we
 *     must NOT claim completion)
 *   - awaitResult resolves             → completed (output may be "")
 */

import {
  type SpawnSubagentContext,
  type SpawnSubagentParams,
  spawnSubagentDirect,
} from "../agents/subagent-spawn.js";
import type { ILocalResultBroker } from "../builderforce/ports.js";
import { logDebug } from "../logger.js";
import { awaitLocalSubagentResult } from "./local-result-broker.js";

export const LOCAL_SUBAGENT_DEFAULT_TIMEOUT_MS = 600_000;

export type LocalSubagentOutcome =
  | { status: "completed"; output: string; childSessionKey?: string }
  | { status: "failed"; error: string };

/** Default broker: the in-process lifecycle-event waiter. */
const defaultBroker: ILocalResultBroker = {
  awaitResult: (runId, childSessionKey, timeoutMs) =>
    awaitLocalSubagentResult(runId, childSessionKey, timeoutMs),
};

export type DispatchLocalSubagentOptions = {
  params: SpawnSubagentParams;
  ctx: SpawnSubagentContext;
  broker?: ILocalResultBroker;
  timeoutMs?: number;
  /** Used only in the "result not received" error text. */
  targetLabel?: string;
};

export async function dispatchLocalSubagent(
  opts: DispatchLocalSubagentOptions,
): Promise<LocalSubagentOutcome> {
  const spawnResult = await spawnSubagentDirect(opts.params, opts.ctx);
  if (spawnResult.status !== "accepted") {
    return { status: "failed", error: spawnResult.error || "Failed to spawn subagent" };
  }
  const broker = opts.broker ?? defaultBroker;
  const timeoutMs = opts.timeoutMs ?? LOCAL_SUBAGENT_DEFAULT_TIMEOUT_MS;
  try {
    const output = await broker.awaitResult(
      spawnResult.runId ?? "",
      spawnResult.childSessionKey ?? "",
      timeoutMs,
    );
    return {
      status: "completed",
      output,
      ...(spawnResult.childSessionKey ? { childSessionKey: spawnResult.childSessionKey } : {}),
    };
  } catch (err) {
    logDebug(
      `[local-subagent-dispatch] awaitResult timed out / failed for runId=${spawnResult.runId}, childSessionKey=${spawnResult.childSessionKey}: ${String(err)}`,
    );
    const label = opts.targetLabel ? ` for "${opts.targetLabel}"` : "";
    return { status: "failed", error: `Subagent result not received${label}: ${String(err)}` };
  }
}
