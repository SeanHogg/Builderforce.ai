/**
 * A Stop that lands while a start is still on its way to the host. The editor's start does
 * work BEFORE the host claims the chat (the change-set baseline is a git capture), and the
 * host drops a Stop for a chat it has not claimed — so a Stop in that window was lost and
 * the run started anyway. The gate holds such a Stop and hands it over the moment the host
 * has claimed the key, where it stops the run before its loop starts (`runSteer.ts`).
 *
 * No `vscode` import: tested directly (`hostStartGate.test.ts`).
 */

import { stopIntent } from "@builderforce/agent-tools/run-guards";
import type { BrainRunHost } from "../brain/brainRunHostContract";
import { messageOf } from "../shared/messageOf";
import { kernelExecutor, localAgentExecutorLabel, type RunExecutor } from "./runExecutor";

type Gated = Pick<BrainRunHost, "start" | "stop" | "steer" | "steerTurns" | "gateSettled">;
type StartPayload = Parameters<BrainRunHost["start"]>[0];

/** The gate failed before calling the host, so its queued direction has not been admitted. */
export class HostStartSetupError extends Error {
  constructor(cause: unknown, readonly stopped: boolean) {
    super(messageOf(cause), { cause });
  }
}

/**
 * `host` with its start routed through `around` (which must call `start` exactly once) and
 * a Stop asked meanwhile — the button or a typed stop — delivered once the executor has the key.
 *
 * The ONE door every run opens through: `start` dispatches to the run's executor AFTER the gate
 * (`runExecutor.ts`: the kernel, or the local agent the run names), so a local agent's turn gets the
 * same run id, journal and change set as a kernel run. `around` is told the executor's label.
 */
export function gateStarts(
  host: Gated,
  around: (payload: StartPayload, start: (runId?: string) => Promise<void>, executor: string) => Promise<void>,
  localAgent?: (agentId: string) => RunExecutor,
): Gated & { holdStop(key: number): void; startPending(key: number): boolean } {
  const kernel = kernelExecutor(host);
  const pending = new Set<{ key: number; stopped: boolean }>();
  const hold = (key: number): void => {
    for (const start of pending) if (start.key === key) start.stopped = true;
  };
  return {
    holdStop: hold,
    startPending: key => [...pending].some(attempt => attempt.key === key),
    async start(payload) {
      const key = payload.chatId;
      const attempt = { key, stopped: false };
      pending.add(attempt);
      let enteredHost = false;
      const agentId = localAgent && payload.localAgent;
      try {
        await around(payload, (runId) => {
          enteredHost = true;
          pending.delete(attempt);
          // Each executor claims the key before its first await, so the Stop is heard now.
          const executor = agentId && localAgent ? localAgent(agentId) : kernel;
          const started = executor.start(payload, runId);
          if (attempt.stopped) executor.stop(key);
          return started;
        }, agentId ? localAgentExecutorLabel(agentId) : kernel.label);
      } catch (error) {
        if (enteredHost) throw error;
        throw new HostStartSetupError(error, attempt.stopped);
      } finally {
        if (pending.delete(attempt)) host.gateSettled?.();
      }
    },
    stop(key) {
      hold(key);
      host.stop(key);
    },
    steer(key, text, attachments) {
      if (stopIntent(text)) hold(key);
      host.steer(key, text, attachments);
    },
    steerTurns(key, turns) {
      if (turns.some((turn) => stopIntent(turn.text))) hold(key);
      host.steerTurns(key, turns);
    },
  };
}
