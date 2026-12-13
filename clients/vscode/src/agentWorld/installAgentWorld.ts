import type { RunHostMessage, RunSink } from "../brain/brainRunHostProtocol";
import { hostLog } from "../host/hostLog";
import { messageOf } from "../shared/messageOf";
import { createAcpAdapter } from "./acpAdapter";
import { attachApprovals } from "./approvalAdapter";
import { createAgentWorldHub, type AgentWorldHub } from "./agentWorldHub";
import { createChildAdapter } from "./childAdapter";
import { createRunHostAdapter } from "./runHostAdapter";

/**
 * Build the host's one `AgentWorldHub` and feed it from every source that exists at activation: the run host's relay (chat
 * runs, their sub-agents), the local ACP agents' session updates and the native approval modal. A workforce is attached
 * when one starts (`workforceAdapter.ts`). Returns the hub and the two seams the activation wires.
 */
export interface InstalledAgentWorld {
  hub: AgentWorldHub;
  /** Pass to `createVsCodeLocalAgentRuns` (`onUpdate` / `onTurnEnd`). */
  acp: ReturnType<typeof createAcpAdapter>;
  /** Attach to the run host: ONE sink, so the host's replay of known runs reaches the hub once. */
  runSink: RunSink;
  dispose(): void;
}

export function installAgentWorld(): InstalledAgentWorld {
  const hub = createAgentWorldHub({ log: hostLog });
  const adapters = [createRunHostAdapter(hub), createChildAdapter(hub)];
  const runSink: RunSink = {
    post(message: RunHostMessage) {
      for (const adapter of adapters) {
        try {
          adapter.handle(message);
        } catch (error) {
          hostLog(`[agent world] a run message could not be mapped (${message.type}): ${messageOf(error)}`);
        }
      }
    },
  };
  const offApprovals = attachApprovals(hub);
  return {
    hub,
    acp: createAcpAdapter(hub),
    runSink,
    dispose() {
      offApprovals();
      hub.dispose();
    },
  };
}
