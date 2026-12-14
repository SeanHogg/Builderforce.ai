import * as vscode from "vscode";
import { resolveRunConfirm, runWorkflowSink, startEngineRun, stopRun } from "@seanhogg/builderforce-brain-embedded";
import type { BrainRunHost } from "../brain/brainRunHostContract";
import { localBrainApplication } from "../localFirst/localFirstStore";
import { localAgentServices } from "./localAgentServices";
import { LocalAgentSessions } from "./localAgentSessions";
import { hostAutoApprove } from "./autoApproveState";
import { createLocalAgentRuns, type LocalAgentRunPorts, type LocalAgentRuns } from "./localAgentWebviewRun";

/**
 * The webview's local-agent runs, wired to the editor: the shared agent pool, the run store the Brain loop lives in, the local-first
 * chat persistence a Brain run saves through, and the run host that relays the run to the panels.
 */
export function createVsCodeLocalAgentRuns(ctx: vscode.ExtensionContext, runHost: BrainRunHost, hooks: Pick<LocalAgentRunPorts, "onUpdate" | "onTurnEnd"> & { onChatsChanged: () => void }): LocalAgentRuns {
  const { registry, pool } = localAgentServices(ctx);
  return createLocalAgentRuns({
    agents: registry,
    pool,
    sessions: new LocalAgentSessions(ctx.workspaceState),
    relay: (chatId) => runHost.relayEngineRun(chatId),
    broadcast: (message) => runHost.broadcast(message),
    store: { start: startEngineRun, stop: stopRun, confirm: resolveRunConfirm },
    persistence: { sendMessages: (chatId, messages) => localBrainApplication(ctx).persistence.sendMessages(chatId, messages) },
    cwd: () => vscode.workspace.workspaceFolders?.[0]?.uri.fsPath,
    autoApprove: hostAutoApprove,
    // The turn's hops land in the run key's cell, relayed to the panel with the trace (the execution path).
    workflow: runWorkflowSink,
    onChatsChanged: hooks.onChatsChanged,
    ...(hooks.onUpdate ? { onUpdate: hooks.onUpdate } : {}),
    ...(hooks.onTurnEnd ? { onTurnEnd: hooks.onTurnEnd } : {}),
  });
}
