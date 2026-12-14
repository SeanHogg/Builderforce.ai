/**
 * WHO executes a run once the gated start has opened it (`hostStartGate.ts`) — resolved in ONE place from
 * data on the run: a run that names a local ACP agent (`WebviewRunStart.localAgent`: the composer's pick, or a
 * sub-agent spawned on one) runs on that agent; every other run runs on the kernel (the Brain run host).
 *
 * Before this, the panel's verb router chose BEFORE the gate, so a local-agent turn skipped the run id, the
 * journal, the change set and the delta that every kernel run gets. Now both executors sit behind the one door.
 *
 * No `vscode` import: tested directly.
 */

import type { BrainRunHost } from "../brain/brainRunHostContract";
import type { WebviewRunStart } from "../brain/brainRunHostProtocol";
import type { LocalAgentRuns, LocalAgentRunStart } from "../agents/localAgentWebviewRun";

/** The surface every editor run comes in through (`startRun`'s `entryPoint`, every host-measured span's). */
export const HOST_ENTRY_POINT = "vscode";

/** The executor label a run's workflow spans and its execution path carry. */
export const KERNEL_EXECUTOR = "kernel";
export const localAgentExecutorLabel = (agentId: string): string => `local-agent:${agentId}`;

export interface RunExecutor {
  /** `kernel` | `local-agent:<id>`. */
  label: string;
  /** Run the opened start under `runId`; resolves once it settled. Never rejects for a run's own failure (it reports that itself). */
  start(payload: WebviewRunStart, runId?: string): Promise<void>;
  /** A Stop that was asked while the start was on its way, delivered once the executor holds the key. */
  stop(key: number): void;
}

/** The kernel: the Brain run host's own start. */
export function kernelExecutor(host: Pick<BrainRunHost, "start" | "stop">): RunExecutor {
  return {
    label: KERNEL_EXECUTOR,
    start: (payload, runId) => (runId ? host.start(payload, runId) : host.start(payload)),
    stop: (key) => host.stop(key),
  };
}

/**
 * The local-agent executor over the ONE `LocalAgentRuns` (read lazily: the composition root builds it after the host).
 * `failures` keeps each run key's last reported failure, for a sub-agent's start that must report it (`startLocalAgent`).
 */
export function localAgentExecutor(runs: () => LocalAgentRuns | undefined, failures: Map<number, string>, notReady: string) {
  return (agentId: string): RunExecutor => ({
    label: localAgentExecutorLabel(agentId),
    async start(payload, runId) {
      const local = runs();
      // The payload IS the local-agent start: a sub-agent's carries its lineage (`LocalAgentRunStart.child`) on the same object.
      const failure = local ? await local.start({ ...(payload as LocalAgentRunStart), ...(runId ? { runId } : {}) }) : notReady;
      if (failure === undefined) failures.delete(payload.chatId);
      else failures.set(payload.chatId, failure);
    },
    stop: (key) => void runs()?.stop(key),
  });
}

/** The executor of a run: its named local agent when one can run it, else the kernel. THE one place the choice is made. */
export function resolveRunExecutor(payload: WebviewRunStart, kernel: RunExecutor, localAgent?: (agentId: string) => RunExecutor): RunExecutor {
  return payload.localAgent && localAgent ? localAgent(payload.localAgent) : kernel;
}
