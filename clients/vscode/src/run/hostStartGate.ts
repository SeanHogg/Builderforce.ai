/**
 * A Stop that lands while a start is still on its way to the host. The editor's start does
 * work BEFORE the host claims the chat (the change-set baseline is a git capture), and the
 * host drops a Stop for a chat it has not claimed — so a Stop in that window was lost and
 * the run started anyway. The gate holds such a Stop and hands it over the moment the host
 * has claimed the key, where it stops the run before its loop starts (`runSteer.ts`).
 *
 * No `vscode` import: tested directly (`hostStartGate.test.ts`).
 */

import { stopIntent } from "@builderforce/run-guards";
import type { BrainRunHost } from "../brain/brainRunHostContract";
import { messageOf } from "../shared/messageOf";
import { kernelExecutor, resolveRunExecutor, type RunExecutor } from "./runExecutor";

type Gated = Pick<BrainRunHost, "start" | "stop" | "steer" | "steerTurns">;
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
): Gated {
  const kernel = kernelExecutor(host);
  /** Chats whose start has not reached the host yet. */
  const starting = new Set<number>();
  /** Of those, the ones a Stop was asked for. */
  const stopAsked = new Set<number>();
  const hold = (key: number): void => {
    if (starting.has(key)) stopAsked.add(key);
  };
  return {
    async start(payload) {
      const key = payload.chatId;
      starting.add(key);
      let enteredHost = false;
      const executor = resolveRunExecutor(payload, kernel, localAgent);
      try {
        await around(payload, (runId) => {
          enteredHost = true;
          starting.delete(key);
          // Each executor claims the key before its first await, so the Stop is heard now.
          const started = executor.start(payload, runId);
          if (stopAsked.delete(key)) executor.stop(key);
          return started;
        }, executor.label);
      } catch (error) {
        if (enteredHost) throw error;
        starting.delete(key);
        throw new HostStartSetupError(error, stopAsked.delete(key));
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
