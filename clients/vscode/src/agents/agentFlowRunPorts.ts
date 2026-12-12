/**
 * The editor's side of a run's Agent Flow: read what `createAgentFlowRun` needs from the machine (the installed agents, the
 * person's policy, the viewer's account tier) and hand the run host its two seams — the tool catalog's `agentFlow` read and the
 * run directives' Agent Flow text. The decisions are `agentFlowRun.ts`'s; this file only reads.
 */
import * as vscode from "vscode";
import type { LocalAgentOption, ViewerTier } from "@seanhogg/builderforce-brain-embedded";
import { createViewerTierReader } from "./viewerTierRead";
import { getModels, SECRET_KEY } from "../gateway/gateway";
import { hostLog } from "../host/hostLog";
import { messageOf } from "../shared/messageOf";
import { START_READ_BUDGET_MS } from "../shared/degradedRead";
import type { RunDirectives } from "../hooks/runHooks";
import { createAgentFlowRun, withAgentFlowDirective, type AgentFlowRun } from "./agentFlowRun";
import { readAgentFlow } from "./agentFlowSettings";
import { localAgentServices } from "./localAgentServices";

/**
 * Signed out, free or paid. Paid status comes from the gateway's model surface (the catalogue the host already holds while it is fresh);
 * a read that fails or is slow keeps the last tier read for this sign-in rather than treating a paid person as free (`viewerTierRead.ts`).
 */
export const readViewerTier: (secrets: vscode.SecretStorage) => Promise<ViewerTier> = createViewerTierReader<vscode.SecretStorage>({
  apiKey: (secrets) => Promise.resolve(secrets.get(SECRET_KEY)),
  isPaid: async (secrets) => (await getModels(secrets, false, START_READ_BUDGET_MS)).identity.product === "pro",
  log: hostLog,
  describe: messageOf,
});

/** This run's Agent Flow, read now. */
export async function agentFlowRunFor(ctx: vscode.ExtensionContext): Promise<AgentFlowRun> {
  const [agents, tier] = await Promise.all([
    localAgentServices(ctx).registry.list() as Promise<readonly LocalAgentOption[]>,
    readViewerTier(ctx.secrets),
  ]);
  return createAgentFlowRun(agents, readAgentFlow(), tier);
}

/** The catalog options that wire delegation to the person's Agent Flow: the agents it may name, and the plan that limits and models them. */
export function agentFlowToolOptions(ctx: vscode.ExtensionContext) {
  return {
    localAgents: () => localAgentServices(ctx).registry.list(),
    agentFlow: () => agentFlowRunFor(ctx),
  };
}

/** The run's directives with the Agent Flow text attached for a top-level Work run; a failed read leaves them as they were (reported). */
export async function directivesWithAgentFlow(
  ctx: vscode.ExtensionContext,
  base: Promise<RunDirectives | undefined>,
  scope: "run" | "subagent",
  chatMode: string | undefined,
): Promise<RunDirectives | undefined> {
  const directives = await base;
  if (scope !== "run") return directives;
  try {
    return withAgentFlowDirective(directives, await agentFlowRunFor(ctx), scope, chatMode);
  } catch (error) {
    hostLog(`[agent flow] roles not named in this run (${messageOf(error)}).`);
    return directives;
  }
}
